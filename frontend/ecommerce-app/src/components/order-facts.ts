import { Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import type { Order } from "@/api/types";
import { formatDate, formatMoney, statusLabel } from "@/lib/utils";

/** Where an order goes and how it was paid. What is put inside stands below, with the attribute `first` above. */
@Component({
  selector: "app-order-facts",
  imports: [RouterLink],
  host: { class: "card block h-fit divide-y px-6 text-sm" },
  template: `
    <ng-content select="[first]" />
    @if (order().shippingAddress; as to) {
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
      <p class="mt-2 text-muted-foreground">{{ payment() }}</p>
      @if (order().invoiceNumber) {
        <a [routerLink]="['/invoice', order().id]" class="underline underline-offset-4">Invoice {{ order().invoiceNumber }}</a>
      }
      @if (order().couponCode) {
        <p class="text-muted-foreground">Coupon {{ order().couponCode }}</p>
      }
    </section>
    @if (order().notes) {
      <section class="py-5">
        <h2 class="font-medium tracking-normal">Note</h2>
        <p class="mt-2 whitespace-pre-line break-words text-muted-foreground">{{ order().notes }}</p>
      </section>
    }
    <ng-content />
  `,
})
export class OrderFacts {
  readonly order = input.required<Order>();
  protected readonly payment = computed(() => {
    const { paymentStatus, paidAt, items, totalAmount, currency } = this.order();
    const back = items.reduce((sum, i) => sum + (i.returnStatus === "APPROVED" ? (i.refundAmount ?? 0) : 0), 0);
    if (!paymentStatus) return "Unknown";
    if (paymentStatus === "PARTIALLY_REFUNDED" && back) {
      return `Partially refunded · ${formatMoney(back, currency)} of ${formatMoney(totalAmount, currency)}`;
    }
    return `${paymentStatus === "COMPLETED" ? "Paid" : statusLabel(paymentStatus)}${paidAt ? ` · ${formatDate(paidAt)}` : ""}`;
  });
}
