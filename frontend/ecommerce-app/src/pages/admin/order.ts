import { Component, computed, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideFileText } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getAnyOrder } from "@/api/orders";
import { AdminHeader } from "@/components/admin-header";
import { CancelOrder } from "@/components/cancel-order";
import { OrderFacts } from "@/components/order-facts";
import { OrderProgress } from "@/components/order-progress";
import { OrderReceipt } from "@/components/order-receipt";
import { OrderSkeleton } from "@/components/order-skeleton";
import { OrderStatusSelect } from "@/components/order-status";
import { ShipDialog } from "@/components/ship-dialog";
import { returnBadge, returnUntil } from "@/lib/returns";
import { formatDate, formatDay, formatMoney, statusBadge, statusLabel } from "@/lib/utils";

/** One order as an admin sees it: move it on, cancel it, answer its returns. */
@Component({
  selector: "app-admin-order",
  imports: [
    AdminHeader,
    CancelOrder,
    LucideFileText,
    OrderFacts,
    OrderProgress,
    OrderReceipt,
    OrderSkeleton,
    OrderStatusSelect,
    RouterLink,
    ShipDialog,
  ],
  template: `
    <app-admin-header
      [title]="order.data()?.orderNumber?.replace('ORD-', '#') ?? 'Order'"
      [parent]="{ label: 'Orders', link: '/admin/orders' }"
    >
      @if (order.data(); as o) {
        <span badge class="flex flex-wrap gap-1.5">
          <span class="badge" [class]="statusBadge(o.status)">{{ statusLabel(o.status) }}</span>
          @if (returnBadge(o); as r) {
            <!-- No room on a phone. The item itself shows it too. -->
            <span class="badge max-sm:hidden" [class]="r.badge">{{ r.label }}</span>
          }
        </span>
      }
      @if (order.data()?.invoiceNumber) {
        <a [routerLink]="['/invoice', id()]" class="btn btn-outline btn-sm"><svg lucideFileText></svg> Invoice</a>
      }
    </app-admin-header>
    @if (order.data(); as o) {
      <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div class="stagger min-w-0 space-y-4">
          <section class="card p-6" aria-label="Progress">
            <app-order-progress [order]="o" />
            @if (["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED"].includes(o.status)) {
              <div class="mt-5 flex flex-wrap items-center gap-2 border-t pt-4">
                <app-order-status [order]="o" />
                <app-cancel-order [order]="o" [admin]="true" />
                @if (o.status === "SHIPPED") {
                  <button type="button" class="btn btn-outline btn-sm" (click)="tracking.set(true)">
                    {{ o.trackingNumber ? "Change tracking" : "Add tracking" }}
                  </button>
                  @if (tracking()) {
                    <app-ship-dialog [order]="o" (closed)="tracking.set(false)" />
                  }
                }
              </div>
            } @else if (note(); as text) {
              <p class="mt-5 border-t pt-4 text-sm text-muted-foreground">{{ text }}</p>
            }
          </section>
          <app-order-receipt [order]="o" [admin]="true" />
        </div>
        <app-order-facts [order]="o">
          <section first class="py-5">
            <h2 class="font-medium tracking-normal">Customer</h2>
            <p class="mt-2 break-words">
              <a [routerLink]="['/admin/users', o.userId]" class="underline underline-offset-4">{{ o.userEmail || "Open customer" }}</a>
            </p>
          </section>
        </app-order-facts>
      </div>
    } @else if (order.isError()) {
      <div class="card p-10 text-center text-sm">
        <p role="alert">The order did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="order.refetch()">Try again</button>
      </div>
    } @else {
      <app-order-skeleton />
    }
  `,
})
export class AdminOrderPage {
  readonly id = input.required<string>();
  protected readonly returnBadge = returnBadge;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;
  protected readonly tracking = signal(false);

  protected readonly order = injectQuery(() => ({
    queryKey: ["admin", "order", this.id()],
    queryFn: () => getAnyOrder(this.id()),
  }));

  /** What happens next to an order that is delivered or cancelled. */
  protected readonly note = computed(() => {
    const o = this.order.data();
    if (!o) return undefined;
    if (o.status === "CANCELLED") {
      if (o.paymentStatus === "REFUNDED") return `${formatMoney(o.totalAmount, o.currency)} went back to the customer.`;
      return o.paymentStatus === "COMPLETED" ? "The money is on its way back to the customer." : undefined;
    }
    const until = returnUntil(o);
    const open = o.items.filter((i) => !i.returnStatus).length;
    if (!until || !open) return undefined;
    if (until.getTime() <= Date.now()) return `The 7 return days ended on ${formatDay(until.toISOString())}.`;
    return open === o.items.length
      ? `The customer can ask for a return until ${formatDate(until)}.`
      : `The other items can come back until ${formatDate(until)}.`;
  });
}
