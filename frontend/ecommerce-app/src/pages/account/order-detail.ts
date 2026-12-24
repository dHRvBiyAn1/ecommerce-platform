import { Component, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideChevronLeft } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getOrder } from "@/api/orders";
import { CancelOrder } from "@/components/cancel-order";
import { OrderProgress } from "@/components/order-progress";
import { OrderReceipt } from "@/components/order-receipt";
import { PageSpinner } from "@/components/spinner";
import { seo } from "@/lib/seo";
import { formatDate, statusBadge, statusLabel } from "@/lib/utils";

@Component({
  selector: "app-order-detail",
  imports: [CancelOrder, LucideChevronLeft, OrderProgress, OrderReceipt, PageSpinner, RouterLink],
  template: `
    <a routerLink="/account/orders" class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <svg lucideChevronLeft class="size-4"></svg> Orders
    </a>
    @if (order.data(); as o) {
      <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="flex flex-wrap items-center gap-3 text-2xl font-semibold md:text-3xl">
            {{ o.orderNumber }}
            <span class="badge tracking-normal" [class]="statusBadge(o.status)">{{ statusLabel(o.status) }}</span>
          </h1>
          <p class="mt-1 text-sm text-muted-foreground">{{ formatDate(o.createdAt) }}</p>
        </div>
        <app-cancel-order [order]="o" />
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
          <div class="card h-fit divide-y px-6 text-sm">
            @if (o.shippingAddress; as to) {
              <section class="py-5">
                <h2 class="font-medium tracking-normal">Delivery address</h2>
                <address class="mt-2 not-italic text-muted-foreground">
                  {{ to.fullName }}<br />{{ to.street }}<br />{{ to.city }}, {{ to.state }} {{ to.zipCode }}<br />{{ to.country }}<br />{{
                    to.phone
                  }}
                </address>
              </section>
            }
            <section class="py-5">
              <h2 class="font-medium tracking-normal">Payment</h2>
              <p class="mt-2 text-muted-foreground">
                {{ o.paymentStatus ? statusLabel(o.paymentStatus) : "Unknown" }}{{ o.paidAt ? " · " + formatDate(o.paidAt) : "" }}
              </p>
              @if (o.invoiceNumber) {
                <a [routerLink]="['/invoice', o.id]" class="underline underline-offset-4">Invoice {{ o.invoiceNumber }}</a>
              }
              @if (o.couponCode) {
                <p class="text-muted-foreground">Coupon {{ o.couponCode }}</p>
              }
            </section>
            @if (o.notes) {
              <section class="py-5">
                <h2 class="font-medium tracking-normal">Your note</h2>
                <p class="mt-2 whitespace-pre-line text-muted-foreground">{{ o.notes }}</p>
              </section>
            }
            <p class="py-5"><a routerLink="/help" class="underline underline-offset-4">Need help?</a></p>
          </div>
        </div>
      </div>
    } @else if (order.isError()) {
      <p class="card mt-6 p-10 text-center text-muted-foreground" role="alert">We could not find this order.</p>
    } @else {
      <app-page-spinner />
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
  }));

  constructor() {
    seo({ title: "Your order", noindex: true });
  }
}
