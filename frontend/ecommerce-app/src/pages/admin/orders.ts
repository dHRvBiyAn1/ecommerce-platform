import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideDownload } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { listAllOrders } from "@/api/orders";
import type { Order, OrderStatus } from "@/api/types";
import { AdminHeader } from "@/components/admin-header";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { OrderListSkeleton } from "@/components/order-skeleton";
import { OrderStatusSelect } from "@/components/order-status";
import { ProductArt } from "@/components/product-art";
import { downloadCsv } from "@/lib/csv";
import { returnBadge } from "@/lib/returns";
import { formatDate, formatMoney, statusBadge, statusLabel } from "@/lib/utils";

const FILTERS: Record<string, OrderStatus[]> = {
  Unpaid: ["PENDING"],
  "To send": ["CONFIRMED", "PROCESSING"],
  Shipped: ["SHIPPED"],
  Delivered: ["DELIVERED"],
  Cancelled: ["CANCELLED", "REFUNDED"],
};

@Component({
  selector: "app-admin-orders",
  imports: [AdminHeader, DataTable, LucideDownload, OrderListSkeleton, OrderStatusSelect, ProductArt, RouterLink, TableRow],
  template: `
    <app-admin-header title="Orders">
      <button type="button" class="btn btn-outline btn-sm" [disabled]="!only(filter()).length" (click)="export()">
        <svg lucideDownload></svg> Export
      </button>
    </app-admin-header>
    @if (result.isLoading()) {
      <app-order-list-skeleton />
    } @else if (result.isError()) {
      <div class="card p-10 text-center text-sm">
        <p>The orders did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
      </div>
    } @else {
      <app-data-table
        [columns]="columns"
        [searchBy]="text"
        searchPlaceholder="Search order or email"
        [emptyText]="orders().length ? 'No order matches.' : 'No orders yet.'"
      >
        <div class="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label="Status">
          @for (f of filters; track f) {
            <button type="button" class="chip" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">
              {{ f }} <span class="tabular-nums opacity-60">{{ only(f).length }}</span>
            </button>
          }
        </div>
        <ng-template [appRow]="only(filter())" let-o>
          <td>
            <a [routerLink]="['/admin/orders', o.id]" class="whitespace-nowrap font-medium hover:underline">{{ o.orderNumber.replace("ORD-", "#") }}</a>
            <span class="block whitespace-nowrap text-xs text-muted-foreground">{{ formatDate(o.createdAt) }}</span>
            <span class="block font-medium tabular-nums md:hidden">{{ formatMoney(o.totalAmount, o.currency) }}</span>
          </td>
          <td class="max-md:hidden">
            <a [routerLink]="['/admin/users', o.userId]" class="hover:underline">{{ o.userEmail }}</a>
          </td>
          <td class="max-md:hidden">
            <div class="flex -space-x-2" [title]="itemsOf(o)">
              @for (it of o.items.slice(0, 3); track it.productId) {
                <app-product-art [seed]="it.sku || it.productId" [imageUrl]="it.imageUrl" class="size-8 !rounded-lg ring-2 ring-card" />
              }
              @if (o.items.length > 3) {
                <span class="grid size-8 place-items-center rounded-lg bg-secondary text-[11px] ring-2 ring-card">+{{ o.items.length - 3 }}</span>
              }
            </div>
          </td>
          <td class="text-right font-medium tabular-nums max-md:hidden">{{ formatMoney(o.totalAmount, o.currency) }}</td>
          <td class="max-md:hidden">
            @if (o.paymentStatus; as paid) {
              <span class="badge" [class]="statusBadge(paid)">{{ paid === "COMPLETED" ? "Paid" : statusLabel(paid) }}</span>
            } @else {
              —
            }
          </td>
          <td>
            <div class="flex flex-col items-start gap-1.5">
              <app-order-status [order]="o" />
              @if (returnBadge(o); as r) {
                <span class="badge" [class]="r.badge">{{ r.label }}</span>
              }
            </div>
          </td>
        </ng-template>
      </app-data-table>
    }
  `,
})
export class AdminOrdersPage {
  protected readonly returnBadge = returnBadge;
  protected readonly formatDate = formatDate;
  protected readonly formatMoney = formatMoney;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;
  protected readonly text = (o: Order) => `${o.orderNumber} ${o.userEmail}`;
  protected readonly itemsOf = (o: Order) => o.items.map((i) => `${i.quantity} × ${i.productName ?? i.sku}`).join(", ");
  protected readonly columns: Column<Order>[] = [
    { label: "Order", value: (o) => o.createdAt },
    { label: "Customer", value: (o) => o.userEmail, wide: true },
    { label: "Items", wide: true },
    { label: "Total", value: (o) => o.totalAmount, right: true, wide: true },
    { label: "Payment", value: (o) => o.paymentStatus, wide: true },
    { label: "Status", value: (o) => o.status },
  ];

  // shortcut: the latest 200 orders, let the server filter and page when older ones are needed here
  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "orders-list"],
    queryFn: () => listAllOrders(200),
  }));
  protected readonly orders = computed(() => this.result.data()?.content ?? []);
  protected readonly filters = ["All", ...Object.keys(FILTERS), "Returns"];
  protected readonly filter = signal("All");
  protected only(filter: string) {
    if (filter === "Returns") return this.orders().filter(returnBadge);
    return this.orders().filter((o) => FILTERS[filter]?.includes(o.status) ?? true);
  }

  protected export() {
    downloadCsv("orders.csv", [
      ["order", "placed (UTC)", "customer", "items", "total", "currency", "payment", "status", "return"],
      ...this.only(this.filter()).map((o) => [
        o.orderNumber,
        o.createdAt,
        o.userEmail,
        this.itemsOf(o),
        o.totalAmount,
        o.currency,
        o.paymentStatus ?? "",
        o.status,
        returnBadge(o)?.label ?? "",
      ]),
    ]);
  }
}
