import { Component, computed, signal } from "@angular/core";
import { injectQuery } from "@tanstack/angular-query";
import {
  type SellerApplication,
  type SellerApplicationStatus,
  approveSellerApplication,
  listSellerApplications,
  rejectSellerApplication,
} from "@/api/seller";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { Dialog } from "@/components/dialog";
import { RejectDialog } from "@/components/reject-dialog";
import { Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { formatDate, statusBadge } from "@/lib/utils";

@Component({
  selector: "app-admin-seller-applications",
  imports: [DataTable, Dialog, RejectDialog, Spinner, TableRow],
  template: `
    <div class="space-y-8">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Operations</p>
          <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight">Seller applications</h1>
        </div>
        <div class="flex gap-2">
          @for (s of filters; track s) {
            <button
              type="button"
              class="btn btn-sm"
              [class]="filter() === s ? 'btn-accent' : 'btn-outline'"
              [attr.aria-pressed]="filter() === s"
              (click)="filter.set(s)"
            >
              {{ s }}
            </button>
          }
        </div>
      </header>

      @if (result.isLoading()) {
        <app-spinner />
      } @else if (applications().length === 0) {
        <div class="card p-10 text-center text-sm text-muted-foreground">
          No {{ filter() === "ALL" ? "" : filter().toLowerCase() }} applications.
        </div>
      } @else {
        <app-data-table
          [columns]="columns"
          [searchBy]="businessName"
          searchPlaceholder="Search by business name…"
          emptyText="No applications match your search."
        >
          <ng-template [appRow]="applications()" let-a>
            <td>
              <button type="button" class="text-left hover:text-accent" (click)="viewing.set(a)">
                <span class="block font-medium">{{ a.businessName }}</span>
                <span class="block text-[11px] text-muted-foreground">GSTIN: {{ a.gstin ?? "—" }}</span>
              </button>
            </td>
            <td class="text-xs">
              <div class="font-medium">{{ a.userEmail }}</div>
              <div class="text-muted-foreground">{{ a.userDisplayName ?? "—" }}</div>
            </td>
            <td class="font-mono text-xs">{{ a.contactPhone }}</td>
            <td class="text-xs text-muted-foreground">{{ formatDate(a.submittedAt) }}</td>
            <td>
              <div class="badge" [class]="statusBadge(a.status)">{{ a.status }}</div>
            </td>
            <td>
              @if (a.status === "PENDING") {
                <div class="inline-flex gap-2">
                  <button
                    type="button"
                    class="btn btn-accent btn-sm"
                    [disabled]="approve.isPending()"
                    (click)="approve.mutate(a.id)"
                  >
                    Approve
                  </button>
                  <button type="button" class="btn btn-outline btn-sm" (click)="rejecting.set(a)">Reject</button>
                </div>
              } @else {
                <button type="button" class="btn btn-ghost btn-sm" (click)="viewing.set(a)">View</button>
              }
            </td>
          </ng-template>
        </app-data-table>
      }
    </div>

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
          <h2 class="font-display text-lg font-semibold leading-none tracking-tight">{{ a.businessName }}</h2>
          <p class="text-sm text-muted-foreground">{{ a.userEmail }} · submitted {{ formatDate(a.submittedAt) }}</p>
        </div>
        <div class="space-y-3 py-2 text-sm">
          <div class="flex items-center justify-between">
            <span class="text-xs text-muted-foreground">Status</span>
            <div class="badge" [class]="statusBadge(a.status)">{{ a.status }}</div>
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
  protected readonly formatDate = formatDate;
  protected readonly statusBadge = statusBadge;
  protected readonly joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");
  protected readonly filters = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;
  protected readonly businessName = (a: SellerApplication) => a.businessName;
  protected readonly columns: Column<SellerApplication>[] = [
    { label: "Business", value: this.businessName },
    { label: "Applicant", value: (a) => a.userEmail },
    { label: "Phone", value: (a) => a.contactPhone },
    { label: "Submitted", value: (a) => a.submittedAt },
    { label: "Status", value: (a) => a.status },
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
    reload: [["admin", "seller-applications"]],
  });
  protected readonly reject = injectChange({
    send: ({ id, reason }: { id: string; reason: string }) => rejectSellerApplication(id, reason),
    done: (a) => `Rejected ${a.businessName}`,
    failed: "Reject failed",
    reload: [["admin", "seller-applications"]],
    then: () => this.rejecting.set(null),
  });
}
