import { Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { getAnyOrder, getOrder } from "@/api/orders";
import { seo } from "@/lib/seo";
import { formatDay, formatMoney, statusLabel } from "@/lib/utils";
import { auth } from "@/stores/auth";

// shortcut: example details, replace them (and the test note below) before selling for real
const SHOP = {
  name: "Étoile Example Store",
  address: ["123 Example Street", "Pune, Maharashtra 411001", "India"],
  gstin: "TEST-NOT-REGISTERED",
};

/** Always black on white, so that it prints the same in both themes. */
@Component({
  selector: "app-invoice",
  imports: [RouterLink],
  template: `
    @if (order.data(); as o) {
      <main class="min-h-screen bg-white text-black">
        <div class="mx-auto max-w-3xl p-6 text-sm md:p-10 print:p-0">
          <div class="mb-8 flex justify-between gap-3 print:hidden">
            <a [routerLink]="[isAdmin() ? '/admin/orders' : '/account/orders', o.id]" class="underline underline-offset-4">Back to the order</a>
            @if (o.invoiceNumber) {
              <button type="button" class="underline underline-offset-4" (click)="print()">Print or save as PDF</button>
            }
          </div>
          @if (o.invoiceNumber) {
            <header class="flex flex-wrap justify-between gap-6">
              <div>
                <h1 class="text-2xl font-semibold">Invoice</h1>
                <p class="mt-2">{{ o.invoiceNumber }}</p>
                <p>Date: {{ formatDay(o.paidAt) }}</p>
                <p>Order: {{ o.orderNumber }}</p>
                @if (o.paymentStatus) {
                  <p>Payment: {{ statusLabel(o.paymentStatus) }}</p>
                }
              </div>
              <address class="not-italic">
                <strong>{{ shop.name }}</strong>
                @for (line of shop.address; track line) {
                  <br />{{ line }}
                }
                <br />GSTIN: {{ shop.gstin }}
              </address>
            </header>
            @if (o.billingAddress ?? o.shippingAddress; as to) {
              <section class="mt-8">
                <h2 class="font-semibold">Bill to</h2>
                <address class="not-italic">
                  {{ to.fullName }}<br />{{ to.street }}<br />{{ to.city }}, {{ to.state }} {{ to.zipCode }}<br />{{ to.country }}
                </address>
              </section>
            }
            <table class="mt-8 w-full text-left tabular-nums">
              <thead>
                <tr class="border-b border-black">
                  <th scope="col" class="py-2">Product</th>
                  <th scope="col" class="py-2 text-right">Quantity</th>
                  <th scope="col" class="py-2 text-right">Price</th>
                  <th scope="col" class="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                @for (item of o.items; track item.productId) {
                  <tr class="border-b border-neutral-300">
                    <td class="py-2">{{ item.productName ?? item.sku }}</td>
                    <td class="py-2 text-right">{{ item.quantity }}</td>
                    <td class="py-2 text-right">{{ formatMoney(item.unitPrice, o.currency) }}</td>
                    <td class="py-2 text-right">{{ formatMoney(item.totalPrice, o.currency) }}</td>
                  </tr>
                }
              </tbody>
              <tfoot>
                @for (row of rows(); track row[0]) {
                  <tr class="last:border-t last:border-black last:font-semibold">
                    <th scope="row" colspan="3" class="py-2 text-right font-[inherit]">{{ row[0] }}</th>
                    <td class="py-2 text-right">{{ formatMoney(row[1], o.currency) }}</td>
                  </tr>
                }
              </tfoot>
            </table>
            <p class="mt-8">Test invoice with example shop details. Not valid for tax.</p>
          } @else {
            <p>This order has no invoice, because it is not paid.</p>
          }
        </div>
      </main>
    } @else if (order.isError()) {
      <p class="p-10 text-center" role="alert">We could not find this order.</p>
    } @else {
      <div class="min-h-screen bg-white">
        <div class="mx-auto max-w-3xl space-y-8 p-6 md:p-10">
          <p class="sr-only" role="status">Loading…</p>
          <div class="skeleton h-24 !bg-neutral-100"></div>
          <div class="skeleton h-28 !bg-neutral-100"></div>
          <div class="skeleton h-64 !bg-neutral-100"></div>
        </div>
      </div>
    }
  `,
})
export class InvoicePage {
  readonly id = input.required<string>();
  protected readonly shop = SHOP;
  protected readonly isAdmin = auth.isAdmin;
  protected readonly formatDay = formatDay;
  protected readonly formatMoney = formatMoney;
  protected readonly statusLabel = statusLabel;

  protected readonly order = injectQuery(() => ({
    queryKey: ["order", this.id()],
    queryFn: () => (auth.isAdmin() ? getAnyOrder(this.id()) : getOrder(this.id())),
  }));
  protected readonly rows = computed(() => {
    const o = this.order.data();
    if (!o) return [];
    const rows: [string, number][] = [
      ["Subtotal", o.subtotal],
      ["Discount", -o.discountAmount],
      ["GST (18%)", o.taxAmount],
      ["Shipping", o.shippingCost],
      ["Total", o.totalAmount],
    ];
    return rows.filter(([name, amount]) => name !== "Discount" || amount < 0);
  });

  constructor() {
    // The browser suggests the page title as the name of the PDF.
    seo(() => ({ title: this.order.data()?.invoiceNumber ?? "Invoice", noindex: true }));
  }

  protected print() {
    window.print();
  }
}
