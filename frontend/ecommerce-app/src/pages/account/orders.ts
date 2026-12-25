import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideChevronRight, LucidePackage } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { listMyOrders } from "@/api/orders";
import type { OrderStatus } from "@/api/types";
import { CancelOrder } from "@/components/cancel-order";
import { OrderListSkeleton } from "@/components/order-skeleton";
import { ProductArt } from "@/components/product-art";
import { returnBadge } from "@/lib/returns";
import { seo } from "@/lib/seo";
import { formatDate, formatMoney, statusBadge, statusLabel } from "@/lib/utils";

const GROUPS: { label: string; statuses?: OrderStatus[] }[] = [
  { label: "All" },
  { label: "In progress", statuses: ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED"] },
  { label: "Delivered", statuses: ["DELIVERED"] },
  { label: "Cancelled", statuses: ["CANCELLED", "REFUNDED"] },
];

@Component({
  selector: "app-orders",
  imports: [CancelOrder, LucideChevronRight, LucidePackage, OrderListSkeleton, ProductArt, RouterLink],
  template: `
    <h1 class="text-3xl font-semibold">Orders</h1>
    @if (result.isLoading()) {
      <app-order-list-skeleton class="mt-5" height="h-44" />
    } @else if (result.isError()) {
      <p class="card mt-6 p-10 text-center text-muted-foreground" role="alert">We could not load your orders.</p>
    } @else {
      <div class="mt-5 flex flex-wrap gap-2" role="group" aria-label="Show orders">
        @for (g of groups(); track g.label) {
          <button type="button" class="chip" [attr.aria-pressed]="group() === g.label" (click)="group.set(g.label)">
            {{ g.label }} <span class="opacity-60">{{ g.orders.length }}</span>
          </button>
        }
      </div>
      <ul class="stagger mt-5 space-y-4">
        @for (o of shown(); track o.id) {
          <li class="card p-5">
            <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div>
                <a [routerLink]="['/account/orders', o.id]" class="font-medium hover:underline">{{ o.orderNumber }}</a>
                <p class="text-sm text-muted-foreground">{{ formatDate(o.createdAt) }}</p>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <span class="badge" [class]="statusBadge(o.status)">{{ statusLabel(o.status) }}</span>
                @if (returnBadge(o); as r) {
                  <span class="badge" [class]="r.badge">{{ r.label }}</span>
                }
              </div>
            </div>
            <div class="mt-4 flex flex-wrap items-center gap-4 border-t pt-4">
              <div class="flex gap-2">
                @for (item of o.items.slice(0, 4); track $index) {
                  <app-product-art [seed]="item.sku || item.productId" [imageUrl]="item.imageUrl" class="w-14" />
                }
                @if (o.items.length > 4) {
                  <span class="grid size-14 place-items-center rounded-xl bg-secondary text-sm">+{{ o.items.length - 4 }}</span>
                }
              </div>
              <p class="min-w-0 flex-1 basis-40 text-sm">
                <span class="line-clamp-1">{{ o.items[0]?.productName ?? o.items[0]?.sku }}</span>
                @if (o.items.length > 1) {
                  <span class="text-muted-foreground"
                    >and {{ o.items.length - 1 }} more {{ o.items.length === 2 ? "product" : "products" }}</span
                  >
                }
              </p>
              <span class="font-semibold tabular-nums">{{ formatMoney(o.totalAmount, o.currency) }}</span>
              <div class="flex gap-2">
                <app-cancel-order [order]="o" />
                <a
                  [routerLink]="['/account/orders', o.id]"
                  class="btn btn-secondary btn-sm"
                  [attr.aria-label]="'Details of ' + o.orderNumber"
                  >Details <svg lucideChevronRight></svg
                ></a>
              </div>
            </div>
          </li>
        } @empty {
          <li class="card p-10 text-center">
            <svg lucidePackage class="mx-auto size-6 text-muted-foreground"></svg>
            <p class="mt-3 font-medium">{{ group() === "All" ? "You have not ordered anything yet" : "No orders here" }}</p>
            @if (group() === "All") {
              <a routerLink="/products" class="btn btn-primary mt-5">Start shopping</a>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class OrdersPage {
  protected readonly formatDate = formatDate;
  protected readonly returnBadge = returnBadge;
  protected readonly formatMoney = formatMoney;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;

  // shortcut: shows the latest 100 orders, add pages when a customer has more.
  protected readonly result = injectQuery(() => ({
    queryKey: ["my-orders"],
    queryFn: () => listMyOrders(0, 100),
  }));
  protected readonly group = signal("All");
  protected readonly groups = computed(() => {
    const orders = this.result.data()?.content ?? [];
    return GROUPS.map(({ label, statuses }) => ({
      label,
      orders: statuses ? orders.filter((o) => statuses.includes(o.status)) : orders,
    }));
  });
  protected readonly shown = computed(() => this.groups().find((g) => g.label === this.group())!.orders);

  constructor() {
    seo({ title: "Orders", noindex: true });
  }
}
