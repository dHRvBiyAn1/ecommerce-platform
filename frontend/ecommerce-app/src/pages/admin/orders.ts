import { Component, computed } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { listAllOrders, updateOrderStatus } from "@/api/orders";
import type { Order, OrderStatus } from "@/api/types";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { ProductArt } from "@/components/product-art";
import { PageSpinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { formatDate, formatMoney, statusBadge } from "@/lib/utils";
import { auth } from "@/stores/auth";

/** The only status changes order-service accepts from an admin. */
const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  CONFIRMED: "PROCESSING",
  PROCESSING: "SHIPPED",
  SHIPPED: "DELIVERED",
};

@Component({
  selector: "app-admin-orders",
  imports: [DataTable, PageSpinner, ProductArt, RouterLink, TableRow],
  template: `
    @if (result.isLoading()) {
      <app-page-spinner />
    } @else {
      <div class="space-y-8">
        <header>
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Operations</p>
          <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight">Orders</h1>
        </header>

        @if (orders().length === 0) {
          <div class="card p-10 text-center text-sm text-muted-foreground">No orders yet.</div>
        } @else {
          <app-data-table
            [columns]="columns"
            [searchBy]="orderNumber"
            searchPlaceholder="Search order #…"
            emptyText="No orders match your search."
          >
            <ng-template [appRow]="orders()" let-o>
              <td>
                <a [routerLink]="['/account/orders', o.id]" class="font-mono text-xs hover:text-accent">{{
                  o.orderNumber
                }}</a>
              </td>
              <td>
                <div class="flex -space-x-2">
                  @for (it of o.items.slice(0, 3); track $index) {
                    <app-product-art [seed]="it.sku || it.productId" class="h-8 w-8 ring-2 ring-background" />
                  }
                </div>
              </td>
              <td class="text-xs">
                <div class="font-medium">{{ o.userEmail }}</div>
                <div class="text-muted-foreground">{{ o.userId.slice(0, 8) }}…</div>
              </td>
              <td class="font-mono text-xs">{{ formatMoney(o.totalAmount, o.currency) }}</td>
              <td class="text-xs text-muted-foreground">{{ formatDate(o.createdAt) }}</td>
              <td>
                @let next = auth.isAdmin() ? nextStatus[o.status] : undefined;
                @if (next) {
                  <select
                    class="select h-8 w-[140px]"
                    [attr.aria-label]="'Status of ' + o.orderNumber"
                    (change)="setStatus(o, $any($event.target))"
                  >
                    <option>{{ o.status }}</option>
                    <option>{{ next }}</option>
                  </select>
                } @else {
                  <div class="badge badge-info">{{ o.status }}</div>
                }
              </td>
              <td>
                @if (o.paymentStatus; as status) {
                  <div class="badge" [class]="statusBadge(status)">{{ status }}</div>
                } @else {
                  <span class="text-xs text-muted-foreground">—</span>
                }
              </td>
            </ng-template>
          </app-data-table>
        }
      </div>
    }
  `,
})
export class AdminOrdersPage {
  protected readonly auth = auth;
  protected readonly nextStatus = NEXT_STATUS;
  protected readonly formatDate = formatDate;
  protected readonly formatMoney = formatMoney;
  protected readonly statusBadge = statusBadge;
  protected readonly orderNumber = (o: Order) => o.orderNumber;
  protected readonly columns: Column<Order>[] = [
    { label: "Order", value: this.orderNumber },
    { label: "Items" },
    { label: "Customer", value: (o) => o.userEmail },
    { label: "Total", value: (o) => o.totalAmount },
    { label: "Placed", value: (o) => o.createdAt },
    { label: "Status", value: (o) => o.status },
    { label: "Payment", value: (o) => o.paymentStatus },
  ];

  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "orders-list"],
    queryFn: () => listAllOrders(0, 200),
  }));
  protected readonly orders = computed(() => this.result.data()?.content ?? []);

  private readonly update = injectChange({
    send: ({ id, status }: { id: string; status: OrderStatus }) => updateOrderStatus(id, status),
    done: () => "Status updated",
    failed: "Update failed",
    reload: [["admin", "orders-list"]],
  });

  protected setStatus(order: Order, select: HTMLSelectElement) {
    this.update.mutate({ id: order.id, status: select.value as OrderStatus });
    // Show the old status until the server has accepted the new one.
    select.value = order.status;
  }
}
