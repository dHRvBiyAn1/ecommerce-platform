import { Component, DestroyRef, computed, effect, inject, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideCheck, LucideLoaderCircle, LucideX } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getOrder } from "@/api/orders";
import { getPayment } from "@/api/payments";
import { CancelOrder } from "@/components/cancel-order";
import { OrderProgress } from "@/components/order-progress";
import { OrderReceipt } from "@/components/order-receipt";
import { seo } from "@/lib/seo";
import { statusBadge, statusLabel } from "@/lib/utils";
import { cart } from "@/stores/cart";

@Component({
  selector: "app-order-success",
  imports: [CancelOrder, LucideCheck, LucideLoaderCircle, LucideX, OrderProgress, OrderReceipt, RouterLink],
  template: `
    @if (order.data(); as o) {
      <div class="container max-w-3xl py-12 md:py-16">
        <div class="stagger text-center" role="status">
          @switch (state()) {
            @case ("paid") {
              <span class="mx-auto grid size-16 animate-pop place-items-center rounded-full bg-accent text-accent-foreground">
                <svg lucideCheck class="size-7"></svg>
              </span>
              <h1 class="mt-6 text-3xl font-semibold md:text-4xl">Thank you. Your order is confirmed.</h1>
              <p class="mt-3 text-muted-foreground">We tell you when the seller sends it.</p>
            }
            @case ("failed") {
              <span class="mx-auto grid size-16 place-items-center rounded-full bg-red-500/10 text-destructive">
                <svg lucideX class="size-7"></svg>
              </span>
              <h1 class="mt-6 text-3xl font-semibold md:text-4xl">The payment did not go through.</h1>
              <p class="mt-3 text-muted-foreground">Your cart is still there, so you can try again.</p>
            }
            @default {
              <span class="mx-auto grid size-16 place-items-center rounded-full bg-secondary">
                <svg lucideLoaderCircle class="size-7 animate-spin"></svg>
              </span>
              <h1 class="mt-6 text-3xl font-semibold md:text-4xl">We are checking your payment.</h1>
              <p class="mt-3 text-muted-foreground">This page updates by itself. You can also close it.</p>
              @if (slow()) {
                <p class="mt-3 text-muted-foreground">
                  Did you not finish the payment? Cancel this order to try again. Your cart stays as it is.
                </p>
                <div class="mt-4"><app-cancel-order [order]="o" /></div>
              }
            }
          }
          <p class="mt-4 flex flex-wrap items-center justify-center gap-2 text-sm">
            Order {{ o.orderNumber }}
            <span class="badge" [class]="statusBadge(paymentStatus() ?? '')"
              >Payment · {{ statusLabel(paymentStatus() ?? "Unknown") }}</span
            >
          </p>
        </div>

        <div class="card mt-10 p-6"><app-order-progress [order]="o" /></div>
        <app-order-receipt class="mt-5" [order]="o" />

        <div class="mt-8 flex justify-center gap-3">
          @if (state() === "failed") {
            <a routerLink="/checkout" class="btn btn-primary">Try again</a>
          } @else {
            <a [routerLink]="['/account/orders', o.id]" class="btn btn-primary">Follow this order</a>
          }
          <a routerLink="/products" class="btn btn-outline">Keep shopping</a>
        </div>
      </div>
    } @else if (order.isError()) {
      <div class="container py-24 text-center">
        <p class="font-medium">We could not load this order.</p>
        <a routerLink="/account/orders" class="btn btn-primary mt-5">My orders</a>
      </div>
    } @else {
      <div class="container max-w-3xl py-12 md:py-16" aria-busy="true">
        <span class="sr-only" role="status">Loading your order…</span>
        <div class="skeleton mx-auto size-16 rounded-full"></div>
        <div class="skeleton mx-auto mt-6 h-9 w-4/5 md:h-10"></div>
        <div class="skeleton mx-auto mt-3 h-6 w-1/2"></div>
        <div class="skeleton mx-auto mt-4 h-6 w-56"></div>
        <div class="skeleton mt-10 h-72 rounded-2xl sm:h-[6.75rem]"></div>
        <div class="skeleton mt-5 h-80 rounded-2xl"></div>
        <div class="mt-8 flex justify-center gap-3">
          <div class="skeleton h-10 w-36 rounded-full"></div>
          <div class="skeleton h-10 w-32 rounded-full"></div>
        </div>
      </div>
    }
  `,
})
export class OrderSuccessPage {
  readonly id = input.required<string>();
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;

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

  protected readonly state = computed(() => {
    const status: string | undefined = this.paymentStatus();
    if (status === "FAILED" || this.order.data()?.status === "CANCELLED") return "failed";
    return status === "COMPLETED" ? "paid" : "waiting";
  });

  /** A paid order is confirmed within seconds. After a reload the payment may never have been made. */
  protected readonly slow = signal(false);

  constructor() {
    const timer = setTimeout(() => this.slow.set(true), 15_000);
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    seo({ title: "Your order", noindex: true });
    effect(() => {
      const state = this.state();
      if (state === "waiting" || cart.pendingAttempt()?.orderId !== this.id()) return;
      // A failed attempt is over: the next try must be a new order.
      if (state === "paid") void cart.clear();
      else cart.setPendingAttempt(null);
    });
  }
}
