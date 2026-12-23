import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import {
  type SellerApplication,
  type SellerApplicationStatus,
  approveSellerApplication,
  listSellerApplications,
  rejectSellerApplication,
} from "@/api/seller";
import { AdminHeader } from "@/components/admin-header";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { Dialog } from "@/components/dialog";
import { RejectDialog } from "@/components/reject-dialog";
import { PageSpinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { ago, formatDate, statusBadge, statusLabel } from "@/lib/utils";

@Component({
  selector: "app-admin-seller-applications",
  imports: [AdminHeader, DataTable, Dialog, PageSpinner, RejectDialog, RouterLink, TableRow],
  template: `
    <app-admin-header title="Seller applications" />
    @if (result.isLoading()) {
      <app-page-spinner />
    } @else {
      <app-data-table
        [columns]="columns"
        [searchBy]="businessName"
        searchPlaceholder="Search by business name"
        [emptyText]="filter() === 'ALL' ? 'No applications.' : 'No ' + filter().toLowerCase() + ' applications.'"
      >
        <div class="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label="Status">
          @for (s of filters; track s) {
            <button type="button" class="chip" [attr.aria-pressed]="filter() === s" (click)="filter.set(s)">{{ statusLabel(s) }}</button>
          }
        </div>
        <ng-template [appRow]="applications()" let-a>
          <td>
            <button type="button" class="group text-left" (click)="viewing.set(a)">
              <span class="block font-medium group-hover:underline">{{ a.businessName }}</span>
              <span class="block text-xs text-muted-foreground">GSTIN {{ a.gstin ?? "—" }}</span>
            </button>
          </td>
          <td class="max-md:hidden">
            <a [routerLink]="['/admin/users', a.userId]" class="hover:underline">{{ a.userDisplayName ?? a.userEmail }}</a>
            <span class="block text-xs text-muted-foreground">{{ a.userEmail }}</span>
          </td>
          <td class="whitespace-nowrap max-md:hidden">{{ a.contactPhone }}</td>
          <td class="whitespace-nowrap max-md:hidden" [title]="formatDate(a.submittedAt)">{{ ago(a.submittedAt) }}</td>
          <td class="max-md:hidden"><span class="badge" [class]="statusBadge(a.status)">{{ statusLabel(a.status) }}</span></td>
          <td>
            <div class="flex justify-end gap-2 max-sm:flex-col">
              @if (a.status === "PENDING") {
                <button type="button" class="btn btn-primary btn-sm" [disabled]="approve.isPending()" (click)="approve.mutate(a.id)">Approve</button>
                <button type="button" class="btn btn-outline btn-sm" (click)="rejecting.set(a)">Reject</button>
              } @else {
                <button type="button" class="btn btn-outline btn-sm" (click)="viewing.set(a)">View</button>
              }
            </div>
          </td>
        </ng-template>
      </app-data-table>
    }

    @let rejected = rejecting();
    <app-reject-dialog
      heading="Reject application"
      [about]="rejected ? rejected.businessName + ' · ' + rejected.userEmail : undefined"
      label="Reason (sent to the applicant)"
      placeholder="Explain what's missing or wrong…"
      [saving]="reject.isPending()"
      (closed)="rejecting.set(null)"
      (rejected)="reject.mutate({ id: rejected!.id, reason: $event })"
    />

    <dialog
      appDialog
      class="dialog"
      aria-label="Seller application"
      [open]="!!viewing()"
      (openChange)="$event || viewing.set(null)"
    >
      @if (viewing(); as a) {
        <div class="space-y-1.5">
          <h2 class="pr-6 text-lg font-semibold">{{ a.businessName }}</h2>
          <p class="text-sm text-muted-foreground">{{ a.userEmail }} · submitted {{ formatDate(a.submittedAt) }}</p>
        </div>
        <div class="space-y-3 py-2 text-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs text-muted-foreground">Status</span>
            <span class="badge" [class]="statusBadge(a.status)">{{ statusLabel(a.status) }}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-xs text-muted-foreground">GSTIN</span><span>{{ a.gstin ?? "—" }}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-xs text-muted-foreground">Contact phone</span><span>{{ a.contactPhone }}</span>
          </div>
          <div class="flex items-center justify-between">
            <span class="text-xs text-muted-foreground">Bank acct (last 4)</span
            ><span>{{ a.bankAccountLast4 ?? "—" }}</span>
          </div>
          @if (a.pickupAddress; as from) {
            <div>
              <div class="text-xs text-muted-foreground">Pickup address</div>
              <div>{{ joined(from.fullName, from.phone) }}</div>
              <div>{{ from.street }}</div>
              <div>{{ joined(from.city, from.state, from.zipCode) }}</div>
              <div>{{ from.country }}</div>
            </div>
          }
          @if (a.notes) {
            <div>
              <div class="text-xs text-muted-foreground">Notes</div>
              <div class="whitespace-pre-wrap">{{ a.notes }}</div>
            </div>
          }
          @if (a.rejectionReason) {
            <div>
              <div class="text-xs text-destructive">Rejection reason</div>
              <div class="whitespace-pre-wrap">{{ a.rejectionReason }}</div>
            </div>
          }
        </div>
      }
    </dialog>
  `,
})
export class AdminSellerApplicationsPage {
  protected readonly ago = ago;
  protected readonly formatDate = formatDate;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;
  protected readonly joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");
  protected readonly filters = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;
  protected readonly businessName = (a: SellerApplication) => a.businessName;
  protected readonly columns: Column<SellerApplication>[] = [
    { label: "Business", value: this.businessName },
    { label: "Applicant", value: (a) => a.userEmail, wide: true },
    { label: "Phone", wide: true },
    { label: "Submitted", value: (a) => a.submittedAt, wide: true },
    { label: "Status", value: (a) => a.status, wide: true },
    { label: "" },
  ];

  protected readonly filter = signal<SellerApplicationStatus | "ALL">("PENDING");
  protected readonly rejecting = signal<SellerApplication | null>(null);
  protected readonly viewing = signal<SellerApplication | null>(null);

  protected readonly result = injectQuery(() => {
    const filter = this.filter();
    return {
      queryKey: ["admin", "seller-applications", filter],
      queryFn: () => listSellerApplications(filter === "ALL" ? undefined : filter, 0, 200),
    };
  });
  protected readonly applications = computed(() => this.result.data()?.content ?? []);

  protected readonly approve = injectChange({
    send: approveSellerApplication,
    done: (a) => `Approved ${a.businessName}`,
    failed: "Approve failed",
    reload: [["admin"]],
  });
  protected readonly reject = injectChange({
    send: ({ id, reason }: { id: string; reason: string }) => rejectSellerApplication(id, reason),
    done: (a) => `Rejected ${a.businessName}`,
    failed: "Reject failed",
    reload: [["admin"]],
    then: () => this.rejecting.set(null),
  });
}
