import { Component, computed, input, signal } from "@angular/core";
import { updateOrderStatus } from "@/api/orders";
import type { Order, OrderStatus } from "@/api/types";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ShipDialog } from "@/components/ship-dialog";
import { injectChange } from "@/lib/change";
import { statusBadge, statusLabel } from "@/lib/utils";

/** The steps of a paid order. order-service lets an admin skip some, but never go back. */
const STEPS: OrderStatus[] = ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];

/** Lets an admin move an order on. An order that cannot move shows its status only. */
@Component({
  selector: "app-order-status",
  imports: [ConfirmDialog, ShipDialog],
  host: { class: "contents" },
  template: `
    @if (later().length) {
      <select
        class="select h-9 w-32"
        [attr.aria-label]="'Status of ' + order().orderNumber"
        [disabled]="update.isPending()"
        (change)="choose($any($event.target))"
      >
        <option [value]="order().status">{{ statusLabel(order().status) }}</option>
        @for (status of later(); track status) {
          <option [value]="status">{{ statusLabel(status) }}</option>
        }
      </select>
      @if (delivering()) {
        <app-confirm-dialog
          heading="Was this order delivered?"
          [about]="order().orderNumber + ': the 7 days to return items start now. You cannot undo this.'"
          action="Yes, delivered"
          [saving]="update.isPending()"
          (closed)="delivering.set(false)"
          (confirmed)="update.mutate('DELIVERED')"
        />
      }
      @if (shipping()) {
        <app-ship-dialog [order]="order()" (closed)="shipping.set(false)" />
      }
    } @else {
      <span class="badge" [class]="statusBadge(order().status)">{{ statusLabel(order().status) }}</span>
    }
  `,
})
export class OrderStatusSelect {
  readonly order = input.required<Order>();
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;
  protected readonly delivering = signal(false);
  protected readonly shipping = signal(false);
  protected readonly later = computed(() => {
    const now = STEPS.indexOf(this.order().status);
    return now < 0 ? [] : STEPS.slice(now + 1);
  });

  protected readonly update = injectChange({
    send: (status: OrderStatus) => updateOrderStatus(this.order().id, status),
    done: () => "Status updated",
    failed: "Update failed",
    reload: [["admin"], ["order"]],
    then: () => this.delivering.set(false),
  });

  protected choose(select: HTMLSelectElement) {
    const status = select.value as OrderStatus;
    // Show the old status until the server has accepted the new one.
    select.value = this.order().status;
    if (status === "DELIVERED") this.delivering.set(true);
    else if (status === "SHIPPED") this.shipping.set(true);
    else this.update.mutate(status);
  }
}
