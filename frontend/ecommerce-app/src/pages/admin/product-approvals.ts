import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { approveProduct, listByApprovalStatus, rejectProduct } from "@/api/products";
import type { Product } from "@/api/types";
import { AdminHeader } from "@/components/admin-header";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { ProductArt } from "@/components/product-art";
import { RejectDialog } from "@/components/reject-dialog";
import { PageSpinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { ago, formatMoney, statusBadge, statusLabel } from "@/lib/utils";

@Component({
  selector: "app-admin-product-approvals",
  imports: [AdminHeader, DataTable, PageSpinner, ProductArt, RejectDialog, RouterLink, TableRow],
  template: `
    <app-admin-header title="Product approvals" />
    @if (result.isLoading()) {
      <app-page-spinner />
    } @else {
      <app-data-table
        [columns]="columns"
        [searchBy]="name"
        searchPlaceholder="Search by product name"
        [emptyText]="'No ' + filter().toLowerCase() + ' products.'"
      >
        <div class="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label="Status">
          @for (s of filters; track s) {
            <button type="button" class="chip" [attr.aria-pressed]="filter() === s" (click)="filter.set(s)">{{ statusLabel(s) }}</button>
          }
        </div>
        <ng-template [appRow]="products()" let-p>
          <td>
            <a [routerLink]="['/admin/products', p.id]" class="group flex items-center gap-3">
              <app-product-art [seed]="p.sku || p.id" [category]="p.categoryId" [imageUrl]="p.imageUrls?.[0]" class="size-10 shrink-0 !rounded-lg" />
              <span class="min-w-0">
                <span class="block font-medium group-hover:underline">{{ p.name }}</span>
                <span class="block text-xs text-muted-foreground">SKU {{ p.sku }}</span>
              </span>
            </a>
          </td>
          <td class="text-right font-medium tabular-nums">{{ formatMoney(p.price) }}</td>
          <td class="whitespace-nowrap max-md:hidden">{{ ago(p.createdAt) }}</td>
          <td class="max-md:hidden">
            <span class="badge" [class]="statusBadge(p.approvalStatus ?? '')">{{ statusLabel(p.approvalStatus ?? "—") }}</span>
          </td>
          <td>
            @if (p.approvalStatus === "PENDING") {
              <div class="flex justify-end gap-2 max-sm:flex-col">
                <button type="button" class="btn btn-primary btn-sm" [disabled]="approve.isPending()" (click)="approve.mutate(p.id)">Approve</button>
                <button type="button" class="btn btn-outline btn-sm" (click)="rejecting.set(p)">Reject</button>
              </div>
            } @else if (p.rejectionReason) {
              <p class="ml-auto max-w-64 truncate text-xs text-muted-foreground" [title]="p.rejectionReason">{{ p.rejectionReason }}</p>
            }
          </td>
        </ng-template>
      </app-data-table>
    }

    @let rejected = rejecting();
    <app-reject-dialog
      heading="Reject product"
      [about]="rejected ? rejected.name + ' · SKU ' + rejected.sku : undefined"
      label="Reason (visible to the seller)"
      placeholder="What needs to change before this can be relisted?"
      [saving]="reject.isPending()"
      (closed)="rejecting.set(null)"
      (rejected)="reject.mutate({ id: rejected!.id, reason: $event })"
    />
  `,
})
export class AdminProductApprovalsPage {
  protected readonly ago = ago;
  protected readonly formatMoney = formatMoney;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;
  protected readonly filters = ["PENDING", "APPROVED", "REJECTED"] as const;
  protected readonly name = (p: Product) => p.name;
  protected readonly columns: Column<Product>[] = [
    { label: "Product", value: this.name },
    { label: "Price", value: (p) => p.price, right: true },
    { label: "Added", value: (p) => p.createdAt, wide: true },
    { label: "Status", value: (p) => p.approvalStatus, wide: true },
    { label: "" },
  ];

  protected readonly filter = signal<(typeof this.filters)[number]>("PENDING");
  protected readonly rejecting = signal<Product | null>(null);

  protected readonly result = injectQuery(() => {
    const filter = this.filter();
    return {
      queryKey: ["admin", "product-approvals", filter],
      queryFn: () => listByApprovalStatus(filter, { size: 200 }),
    };
  });
  protected readonly products = computed(() => this.result.data()?.content ?? []);

  protected readonly approve = injectChange({
    send: approveProduct,
    done: (p) => `Approved ${p.name}`,
    failed: "Approve failed",
    reload: [["admin"], ["products"]],
  });
  protected readonly reject = injectChange({
    send: ({ id, reason }: { id: string; reason: string }) => rejectProduct(id, reason),
    done: (p) => `Rejected ${p.name}`,
    failed: "Reject failed",
    reload: [["admin"]],
    then: () => this.rejecting.set(null),
  });
}
