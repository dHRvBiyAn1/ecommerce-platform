import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { listReturns } from "@/api/orders";
import type { Order, OrderItem } from "@/api/types";
import { AdminHeader } from "@/components/admin-header";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { OrderListSkeleton } from "@/components/order-skeleton";
import { ProductArt } from "@/components/product-art";
import { ReturnAnswer } from "@/components/return-answer";
import { RETURN_BADGES } from "@/lib/returns";
import { formatMoney } from "@/lib/utils";

interface Row {
  order: Order;
  item: OrderItem;
  open: boolean;
}
const FILTERS: Record<string, (row: Row) => boolean> = {
  All: () => true,
  Open: (row) => row.open,
  Answered: (row) => !row.open,
};

/** Every item a customer wants to return, those that wait for an answer first. */
@Component({
  selector: "app-admin-returns",
  imports: [AdminHeader, DataTable, OrderListSkeleton, ProductArt, ReturnAnswer, RouterLink, TableRow],
  template: `
    <app-admin-header title="Returns" />
    @if (result.isLoading()) {
      <app-order-list-skeleton />
    } @else if (result.isError()) {
      <div class="card p-10 text-center text-sm">
        <p role="alert">The returns did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
      </div>
    } @else {
      <app-data-table
        [columns]="columns"
        [searchBy]="text"
        searchPlaceholder="Search item, order or email"
        [emptyText]="rows().length ? 'No return matches.' : 'No returns yet.'"
      >
        <div class="flex gap-1.5" role="group" aria-label="Which returns">
          @for (f of filters; track f) {
            <button type="button" class="chip" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">
              {{ f }} <span class="tabular-nums opacity-60">{{ only(f).length }}</span>
            </button>
          }
        </div>
        <ng-template [appRow]="only(filter())" let-row>
          <td>
            <div class="flex items-center gap-3">
              <app-product-art
                [seed]="row.item.sku || row.item.productId"
                [imageUrl]="row.item.imageUrl"
                class="size-10 shrink-0 !rounded-lg max-md:hidden"
              />
              <div class="min-w-0">
                <p class="font-medium">{{ row.item.quantity }} × {{ row.item.productName ?? row.item.sku }}</p>
                <a [routerLink]="['/admin/orders', row.order.id]" class="whitespace-nowrap text-xs text-muted-foreground underline underline-offset-4">{{
                  row.order.orderNumber.replace("ORD-", "#")
                }}</a>
                <p class="mt-1 break-words text-xs text-muted-foreground md:hidden">
                  “{{ row.item.returnReason }}” · {{ formatMoney(row.item.refundAmount, row.order.currency) }}
                </p>
              </div>
            </div>
          </td>
          <td class="max-md:hidden">
            <a [routerLink]="['/admin/users', row.order.userId]" class="hover:underline">{{ row.order.userEmail }}</a>
          </td>
          <td class="max-w-xs break-words max-md:hidden">{{ row.item.returnReason }}</td>
          <td class="text-right font-medium tabular-nums max-md:hidden">
            {{ formatMoney(row.item.refundAmount, row.order.currency) }}
          </td>
          <td>
            @if (row.open) {
              <app-return-answer [order]="row.order" [item]="row.item" />
            } @else {
              @let badge = badges[row.item.returnStatus!];
              <span class="badge" [class]="badge.badge">{{ badge.label }}</span>
              @if (row.item.returnAnswer) {
                <p class="mt-1 max-w-xs break-words text-xs text-muted-foreground">{{ row.item.returnAnswer }}</p>
              }
            }
          </td>
        </ng-template>
      </app-data-table>
    }
  `,
})
export class AdminReturnsPage {
  protected readonly badges = RETURN_BADGES;
  protected readonly formatMoney = formatMoney;
  protected readonly text = ({ order, item }: Row) => `${item.productName} ${item.sku} ${order.orderNumber} ${order.userEmail}`;
  protected readonly columns: Column<Row>[] = [
    { label: "Item", value: (r) => r.item.productName },
    { label: "Customer", value: (r) => r.order.userEmail, wide: true },
    { label: "Reason", wide: true },
    { label: "Refund", value: (r) => r.item.refundAmount, right: true, wide: true },
    { label: "Answer" },
  ];

  // shortcut: the first 200 orders with a return, open ones first; page on the server when there are more
  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "returns"],
    queryFn: () => listReturns(200),
  }));
  protected readonly rows = computed(() => {
    const rows = (this.result.data()?.content ?? []).flatMap((order) =>
      order.items
        .filter((item) => item.returnStatus)
        .map((item): Row => ({ order, item, open: item.returnStatus === "REQUESTED" })),
    );
    return [...rows.filter((r) => r.open), ...rows.filter((r) => !r.open)];
  });
  protected readonly filters = Object.keys(FILTERS);
  protected readonly filter = signal("All");
  protected only(filter: string) {
    return this.rows().filter(FILTERS[filter]);
  }
}
