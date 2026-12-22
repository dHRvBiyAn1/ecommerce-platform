import { Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideChevronLeft } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getOrder } from "@/api/orders";
import { ProductArt } from "@/components/product-art";
import { PageSpinner } from "@/components/spinner";
import { formatDate, formatMoney } from "@/lib/utils";

@Component({
  selector: "app-order-detail",
  imports: [LucideChevronLeft, PageSpinner, ProductArt, RouterLink],
  template: `
    @if (order.data(); as o) {
      <div class="container py-12">
        <a
          routerLink="/account/orders"
          class="inline-flex items-center gap-1 text-xs uppercase tracking-[0.18em] text-muted-foreground hover:text-accent"
        >
          <svg lucideChevronLeft class="h-3 w-3"></svg> Orders
        </a>

        <header class="mt-4">
          <h1 class="font-display text-3xl font-semibold tracking-tight md:text-4xl">{{ o.orderNumber }}</h1>
          <div class="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>{{ formatDate(o.createdAt) }}</span>
            <div class="badge badge-info">{{ o.status }}</div>
            <div class="badge badge-outline">{{ o.paymentStatus ?? "—" }}</div>
          </div>
        </header>

        <div class="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem]">
          <ul class="card divide-y">
            @for (it of o.items; track it.productId) {
              <li class="flex items-center gap-4 p-5">
                <app-product-art [seed]="it.sku || it.productId" class="h-16 w-16" />
                <div class="min-w-0 flex-1">
                  <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">SKU · {{ it.sku }}</p>
                  <p class="font-display text-base font-semibold tracking-tight">{{ it.productName ?? it.sku }}</p>
                  <p class="text-xs text-muted-foreground">
                    × {{ it.quantity }} &#64; {{ formatMoney(it.unitPrice, o.currency) }}
                  </p>
                </div>
                <span class="font-mono text-sm">{{ formatMoney(it.totalPrice, o.currency) }}</span>
              </li>
            }
          </ul>

          <div class="card h-fit space-y-3 p-6 text-sm">
            <h2 class="font-display text-lg font-semibold tracking-tight">Total</h2>
            <div class="flex items-center justify-between text-muted-foreground">
              <span>Subtotal</span><span class="font-mono">{{ formatMoney(o.subtotal, o.currency) }}</span>
            </div>
            <div class="flex items-center justify-between text-muted-foreground">
              <span>Tax</span><span class="font-mono">{{ formatMoney(o.taxAmount, o.currency) }}</span>
            </div>
            <div class="flex items-center justify-between text-muted-foreground">
              <span>Shipping</span><span class="font-mono">{{ formatMoney(o.shippingCost, o.currency) }}</span>
            </div>
            @if ((o.discountAmount ?? 0) > 0) {
              <div class="flex items-center justify-between text-muted-foreground">
                <span>Discount</span><span class="font-mono">-{{ formatMoney(o.discountAmount, o.currency) }}</span>
              </div>
            }
            <div class="separator"></div>
            <div class="flex items-center justify-between text-base font-semibold">
              <span class="text-muted-foreground">Total</span>
              <span class="font-mono">{{ formatMoney(o.totalAmount, o.currency) }}</span>
            </div>

            @if (o.shippingAddress; as to) {
              <div class="separator my-2"></div>
              <h3 class="font-display text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Shipping to
              </h3>
              <address class="not-italic text-muted-foreground">
                <div>{{ to.fullName }}</div>
                <div>{{ to.street }}</div>
                <div>{{ to.city }}, {{ to.state }} {{ to.zipCode }}</div>
                <div>{{ to.country }}</div>
                <div>{{ to.phone }}</div>
              </address>
            }
          </div>
        </div>
      </div>
    } @else {
      <app-page-spinner />
    }
  `,
})
export class OrderDetailPage {
  readonly id = input.required<string>();
  protected readonly formatDate = formatDate;
  protected readonly formatMoney = formatMoney;

  protected readonly order = injectQuery(() => ({
    queryKey: ["order", this.id()],
    queryFn: () => getOrder(this.id()),
  }));
}
