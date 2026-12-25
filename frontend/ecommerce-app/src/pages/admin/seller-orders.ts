import { Component } from "@angular/core";
import { injectQuery } from "@tanstack/angular-query";
import { listSellerOrders } from "@/api/orders";
import type { SellerOrder } from "@/api/types";
import { AdminHeader } from "@/components/admin-header";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { OrderListSkeleton } from "@/components/order-skeleton";
import { ProductArt } from "@/components/product-art";
import { RETURN_BADGES } from "@/lib/returns";
import { formatDate, formatMoney, statusBadge, statusLabel } from "@/lib/utils";

/** What customers ordered from this seller, and where it goes. A seller only reads here. */
@Component({
  selector: "app-seller-orders",
  imports: [AdminHeader, DataTable, OrderListSkeleton, ProductArt, TableRow],
  template: `
    <app-admin-header title="Orders" />
    @if (result.isLoading()) {
      <app-order-list-skeleton height="h-24" />
    } @else if (result.isError()) {
      <div class="card p-10 text-center text-sm">
        <p role="alert">The orders did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
      </div>
    } @else {
      <app-data-table
        [columns]="columns"
        [searchBy]="text"
        searchPlaceholder="Search order, item or name"
        [emptyText]="orders().length ? 'No order matches.' : 'No orders yet.'"
      >
        <p class="text-sm text-muted-foreground">You see only your own items.</p>
        <ng-template [appRow]="orders()" let-o>
          <td class="align-top">
            <span class="whitespace-nowrap font-medium">{{ o.orderNumber.replace("ORD-", "#") }}</span>
            <span class="block whitespace-nowrap text-xs text-muted-foreground">{{ formatDate(o.createdAt) }}</span>
            <span class="badge mt-1 md:!hidden" [class]="statusBadge(o.status)">{{ statusLabel(o.status) }}</span>
            <address class="mt-2 text-xs not-italic text-muted-foreground md:hidden">{{ address(o) }}</address>
          </td>
          <td class="align-top">
            <ul class="space-y-2">
              @for (item of o.items; track item.productId) {
                <li class="flex items-center gap-3">
                  <app-product-art [seed]="item.sku || item.productId" [imageUrl]="item.imageUrl" class="size-10 shrink-0 !rounded-lg max-md:hidden" />
                  <div class="min-w-0">
                    <p>{{ item.quantity }} × {{ item.productName ?? item.sku }}</p>
                    <p class="text-xs tabular-nums text-muted-foreground">{{ formatMoney(item.totalPrice, o.currency) }}</p>
                    @if (item.returnStatus; as status) {
                      <span class="badge mt-1" [class]="badges[status].badge">{{ badges[status].label }}</span>
                    }
                  </div>
                </li>
              }
            </ul>
          </td>
          <td class="align-top max-md:hidden">
            <address class="max-w-xs not-italic text-muted-foreground">{{ address(o) }}</address>
          </td>
          <td class="align-top max-md:hidden">
            <span class="badge" [class]="statusBadge(o.status)">{{ statusLabel(o.status) }}</span>
          </td>
        </ng-template>
      </app-data-table>
    }
  `,
})
export class SellerOrdersPage {
  protected readonly badges = RETURN_BADGES;
  protected readonly formatDate = formatDate;
  protected readonly formatMoney = formatMoney;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;
  protected readonly text = (o: SellerOrder) =>
    `${o.orderNumber} ${o.shippingAddress?.fullName} ${o.items.map((i) => `${i.productName} ${i.sku}`).join(" ")}`;
  protected readonly columns: Column<SellerOrder>[] = [
    { label: "Order", value: (o) => o.createdAt },
    { label: "Your items" },
    { label: "Deliver to", value: (o) => o.shippingAddress?.fullName, wide: true },
    { label: "Status", value: (o) => o.status, wide: true },
  ];

  // shortcut: the latest 200 orders, page on the server when a seller has more
  protected readonly result = injectQuery(() => ({
    queryKey: ["seller", "orders"],
    queryFn: () => listSellerOrders(200),
  }));
  protected orders() {
    return this.result.data()?.content ?? [];
  }

  protected address({ shippingAddress: to }: SellerOrder) {
    if (!to) return "—";
    return [to.fullName, to.street, to.city, [to.state, to.zipCode].filter(Boolean).join(" "), to.country, to.phone]
      .filter(Boolean)
      .join(", ");
  }
}
