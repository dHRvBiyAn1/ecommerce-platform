import { Component, computed, effect, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideCircleCheck } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getOrder } from "@/api/orders";
import { getPayment } from "@/api/payments";
import { ProductArt } from "@/components/product-art";
import { Spinner } from "@/components/spinner";
import { formatMoney } from "@/lib/utils";
import { cart } from "@/stores/cart";

@Component({
  selector: "app-order-success",
  imports: [LucideCircleCheck, ProductArt, RouterLink, Spinner],
  template: `
    @if (order.data(); as o) {
      <div class="container py-16">
        <div
          class="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-500/10 text-emerald-600 duration-500 animate-in fade-in-0 zoom-in-90"
        >
          <svg lucideCircleCheck class="h-8 w-8"></svg>
        </div>

        <h1 class="mt-6 text-center font-display text-4xl font-semibold tracking-tight md:text-5xl">
          Thank you. Your order's on its way.
        </h1>
        <p class="mt-3 text-center text-sm text-muted-foreground">
          Order <span class="font-mono">{{ o.orderNumber }}</span>
        </p>

        <div class="card mx-auto mt-10 max-w-2xl space-y-4 p-6">
          <div class="flex items-center justify-between">
            <div class="badge" [class]="o.status === 'CONFIRMED' ? 'badge-success' : 'badge-info'">{{ o.status }}</div>
            <div class="badge" [class]="paymentStatus() === 'COMPLETED' ? 'badge-success' : 'badge-warning'">
              Payment · {{ paymentStatus() }}
            </div>
          </div>

          <ul class="divide-y rounded-md border">
            @for (it of o.items; track it.productId) {
              <li class="flex items-center gap-3 p-3">
                <app-product-art [seed]="it.sku || it.productId" class="h-12 w-12" />
                <div class="min-w-0 flex-1">
                  <div class="truncate text-sm font-medium">{{ it.productName ?? it.sku }}</div>
                  <div class="text-xs text-muted-foreground">× {{ it.quantity }}</div>
                </div>
                <span class="font-mono text-sm">{{ formatMoney(it.totalPrice) }}</span>
              </li>
            }
          </ul>

          <div class="grid grid-cols-2 gap-4 pt-2 text-sm">
            <div class="flex items-center justify-between sm:col-span-2">
              <span class="text-muted-foreground">Subtotal</span>
              <span class="font-mono">{{ formatMoney(o.subtotal) }}</span>
            </div>
            <div class="flex items-center justify-between sm:col-span-2">
              <span class="text-muted-foreground">Tax</span>
              <span class="font-mono">{{ formatMoney(o.taxAmount) }}</span>
            </div>
            <div class="flex items-center justify-between sm:col-span-2">
              <span class="text-muted-foreground">Shipping</span>
              <span class="font-mono">{{ formatMoney(o.shippingCost) }}</span>
            </div>
            <div class="flex items-center justify-between border-t pt-3 text-base font-semibold sm:col-span-2">
              <span>Total</span>
              <span class="font-mono">{{ formatMoney(o.totalAmount, o.currency) }}</span>
            </div>
          </div>
        </div>

        <div class="mt-8 flex justify-center gap-3">
          <a routerLink="/account/orders" class="btn btn-accent">View my orders</a>
          <a routerLink="/products" class="btn btn-outline">Keep shopping</a>
        </div>
      </div>
    } @else {
      <div class="container py-24 text-center"><app-spinner label="Confirming your order…" /></div>
    }
  `,
})
export class OrderSuccessPage {
  readonly id = input.required<string>();
  protected readonly formatMoney = formatMoney;

  // Asks again every 2 seconds until the order and its payment are settled.
  protected readonly order = injectQuery(() => ({
    queryKey: ["order", this.id()],
    queryFn: () => getOrder(this.id()),
    refetchInterval: ({ state: { data } }) =>
      !data || data.status === "PENDING" || data.paymentStatus === "PENDING" ? 2000 : false,
  }));
  private readonly payment = injectQuery(() => {
    const paymentId = this.order.data()?.paymentId;
    return {
      queryKey: ["payment", paymentId],
      queryFn: () => getPayment(paymentId!),
      refetchInterval: ({ state: { data } }) => (data?.status === "PENDING" ? 2000 : false),
      enabled: Boolean(paymentId),
    };
  });
  protected readonly paymentStatus = computed(
    () => this.payment.data()?.status ?? this.order.data()?.paymentStatus,
  );

  constructor() {
    effect(() => {
      const paid = this.payment.data()?.status === "COMPLETED";
      if (paid && cart.pendingAttempt()?.orderId === this.id()) void cart.clear();
    });
  }
}
