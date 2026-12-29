import { Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideChevronLeft, LucideFileText } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getOrder } from "@/api/orders";
import { CancelOrder } from "@/components/cancel-order";
import { OrderFacts } from "@/components/order-facts";
import { OrderProgress } from "@/components/order-progress";
import { OrderReceipt } from "@/components/order-receipt";
import { OrderSkeleton } from "@/components/order-skeleton";
import { seo } from "@/lib/seo";
import { canStillChange, formatDate, statusBadge, statusLabel } from "@/lib/utils";

@Component({
  selector: "app-order-detail",
  imports: [CancelOrder, LucideChevronLeft, LucideFileText, OrderFacts, OrderProgress, OrderReceipt, OrderSkeleton, RouterLink],
  template: `
    <a routerLink="/account/orders" class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <svg lucideChevronLeft class="size-4"></svg> Orders
    </a>
    @if (order.data(); as o) {
      <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="flex flex-wrap items-center gap-3 text-2xl font-semibold md:text-3xl">
            {{ o.orderNumber }}
            <span class="badge tracking-normal" role="status" aria-label="Order status" [class]="statusBadge(o.status)">{{ statusLabel(o.status) }}</span>
          </h1>
          <p class="mt-1 text-sm text-muted-foreground">{{ formatDate(o.createdAt) }}</p>
        </div>
        <div class="flex gap-2">
          <app-cancel-order [order]="o" />
          @if (o.invoiceNumber) {
            <a [routerLink]="['/invoice', o.id]" class="btn btn-outline btn-sm"><svg lucideFileText></svg> Invoice</a>
          }
        </div>
      </div>

      <div class="stagger mt-6 space-y-5">
        <section class="card p-6" aria-label="Progress">
          <app-order-progress [order]="o" />
          @if (o.status === "CANCELLED" && o.paymentStatus === "COMPLETED") {
            <p class="mt-4 text-sm text-muted-foreground">We are sending your money back.</p>
          } @else if (o.status === "CANCELLED" && o.paymentStatus === "REFUNDED") {
            <p class="mt-4 text-sm text-muted-foreground">
              We sent your money back. It usually arrives in 5 to 10 working days.
            </p>
          }
        </section>
        <div class="grid gap-5 xl:grid-cols-[1fr_18rem]">
          <app-order-receipt [order]="o" />
          <app-order-facts [order]="o">
            <p class="py-5"><a routerLink="/help" class="underline underline-offset-4">Need help?</a></p>
          </app-order-facts>
        </div>
      </div>
    } @else if (order.isError()) {
      <p class="card mt-6 p-10 text-center text-muted-foreground" role="alert">We could not find this order.</p>
    } @else {
      <div class="skeleton mt-3 h-9 w-72 max-w-full"></div>
      <div class="skeleton mb-6 mt-2 h-4 w-40"></div>
      <app-order-skeleton />
    }
  `,
})
export class OrderDetailPage {
  readonly id = input.required<string>();
  protected readonly formatDate = formatDate;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;

  protected readonly order = injectQuery(() => ({
    queryKey: ["order", this.id()],
    queryFn: () => getOrder(this.id()),
    refetchInterval: ({ state: { data } }) => (data && canStillChange(data) ? 10_000 : false),
  }));

  constructor() {
    seo({ title: "Your order", noindex: true });
  }
}
