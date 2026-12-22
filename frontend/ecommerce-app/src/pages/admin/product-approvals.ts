import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { approveProduct, listByApprovalStatus, rejectProduct } from "@/api/products";
import type { Product } from "@/api/types";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { ProductArt } from "@/components/product-art";
import { RejectDialog } from "@/components/reject-dialog";
import { Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { formatMoney, statusBadge } from "@/lib/utils";

@Component({
  selector: "app-admin-product-approvals",
  imports: [DataTable, ProductArt, RejectDialog, RouterLink, Spinner, TableRow],
  template: `
    <div class="space-y-8">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Operations</p>
          <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight">Product approvals</h1>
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
      } @else if (products().length === 0) {
        <div class="card p-10 text-center text-sm text-muted-foreground">
          No {{ filter().toLowerCase() }} products.
        </div>
      } @else {
        <app-data-table
          [columns]="columns"
          [searchBy]="name"
          searchPlaceholder="Search by product name…"
          emptyText="No products match your search."
        >
          <ng-template [appRow]="products()" let-p>
            <td>
              <a [routerLink]="['/admin/products', p.id]" class="flex items-center gap-3">
                <app-product-art [seed]="p.sku || p.id" [imageUrl]="p.imageUrls?.[0]" class="h-10 w-10" />
                <div>
                  <div class="font-medium hover:text-accent">{{ p.name }}</div>
                  <div class="text-[11px] text-muted-foreground">SKU {{ p.sku }}</div>
                </div>
              </a>
            </td>
            <td class="font-mono text-xs">{{ formatMoney(p.price) }}</td>
            <td class="font-mono text-[11px] text-muted-foreground">{{ p.sellerId.slice(0, 8) }}…</td>
            <td>
              <div class="badge" [class]="statusBadge(p.approvalStatus ?? '')">{{ p.approvalStatus ?? "—" }}</div>
            </td>
            <td>
              @if (p.approvalStatus === "PENDING") {
                <div class="inline-flex gap-2">
                  <button
                    type="button"
                    class="btn btn-accent btn-sm"
                    [disabled]="approve.isPending()"
                    (click)="approve.mutate(p.id)"
                  >
                    Approve
                  </button>
                  <button type="button" class="btn btn-outline btn-sm" (click)="rejecting.set(p)">Reject</button>
                </div>
              } @else if (p.rejectionReason) {
                <div class="max-w-[16rem] truncate text-[11px] text-muted-foreground" [title]="p.rejectionReason">
                  Reason: {{ p.rejectionReason }}
                </div>
              }
            </td>
          </ng-template>
        </app-data-table>
      }
    </div>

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
  protected readonly formatMoney = formatMoney;
  protected readonly statusBadge = statusBadge;
  protected readonly filters = ["PENDING", "APPROVED", "REJECTED"] as const;
  protected readonly name = (p: Product) => p.name;
  protected readonly columns: Column<Product>[] = [
    { label: "Product", value: this.name },
    { label: "Price", value: (p) => p.price },
    { label: "Seller", value: (p) => p.sellerId },
    { label: "Status", value: (p) => p.approvalStatus },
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
    reload: [["admin", "product-approvals"], ["products"]],
  });
  protected readonly reject = injectChange({
    send: ({ id, reason }: { id: string; reason: string }) => rejectProduct(id, reason),
    done: (p) => `Rejected ${p.name}`,
    failed: "Reject failed",
    reload: [["admin", "product-approvals"]],
    then: () => this.rejecting.set(null),
  });
}
