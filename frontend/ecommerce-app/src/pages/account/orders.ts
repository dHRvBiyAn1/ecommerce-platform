import { Component, computed } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { cancelOrder, listMyOrders } from "@/api/orders";
import { ProductArt } from "@/components/product-art";
import { PageSpinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { formatDate, formatMoney, statusBadge } from "@/lib/utils";

@Component({
  selector: "app-orders",
  imports: [PageSpinner, ProductArt, RouterLink],
  template: `
    @if (result.isLoading()) {
      <app-page-spinner />
    } @else {
      <div class="container py-12">
        <header class="mb-8">
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Account</p>
          <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight">My orders</h1>
        </header>

        @if (orders().length === 0) {
          <div class="card p-10 text-center">
            <p class="font-display text-lg">You haven't placed an order yet.</p>
            <a routerLink="/products" class="btn btn-accent mt-4">Start shopping</a>
          </div>
        } @else {
          <ul class="space-y-4">
            @for (o of orders(); track o.id) {
              <li class="card grid gap-4 p-5 sm:grid-cols-[auto_1fr_auto] sm:items-center">
                <div class="flex -space-x-2">
                  @for (it of o.items.slice(0, 4); track $index) {
                    <app-product-art [seed]="it.sku || it.productId" class="h-12 w-12 ring-2 ring-background" />
                  }
                  @if (o.items.length > 4) {
                    <div class="grid h-12 w-12 place-items-center rounded-xl border bg-secondary text-xs">
                      +{{ o.items.length - 4 }}
                    </div>
                  }
                </div>
                <div>
                  <div class="flex flex-wrap items-center gap-2">
                    <a
                      [routerLink]="['/account/orders', o.id]"
                      class="font-display text-base font-semibold hover:text-accent"
                      >{{ o.orderNumber }}</a
                    >
                    <div class="badge" [class]="statusBadge(o.status)">{{ o.status }}</div>
                    <!-- Only when it says something new: "PENDING / PENDING" confused customers. -->
                    @if (o.paymentStatus && o.paymentStatus !== o.status) {
                      <div class="badge badge-outline">{{ o.paymentStatus }}</div>
                    }
                  </div>
                  <p class="mt-1 text-xs text-muted-foreground">
                    Placed {{ formatDate(o.createdAt) }} · {{ o.items.length }}
                    {{ o.items.length === 1 ? "item" : "items" }}
                  </p>
                </div>
                <div class="flex flex-col items-end gap-2">
                  <span class="font-mono text-base font-semibold">{{ formatMoney(o.totalAmount, o.currency) }}</span>
                  @if (o.status === "PENDING" || o.status === "CONFIRMED") {
                    <button type="button" class="btn btn-ghost btn-sm" (click)="cancel.mutate(o.id)">Cancel</button>
                  }
                </div>
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class OrdersPage {
  protected readonly formatDate = formatDate;
  protected readonly formatMoney = formatMoney;
  protected readonly statusBadge = statusBadge;

  protected readonly result = injectQuery(() => ({
    queryKey: ["my-orders"],
    queryFn: () => listMyOrders(0, 40),
  }));
  protected readonly orders = computed(() => this.result.data()?.content ?? []);

  protected readonly cancel = injectChange({
    send: cancelOrder,
    done: () => "Order cancelled",
    failed: "Failed to cancel",
    reload: [["my-orders"]],
  });
}
