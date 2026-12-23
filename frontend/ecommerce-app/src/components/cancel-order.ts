import { Component, computed, input, signal } from "@angular/core";
import { cancelOrder } from "@/api/orders";
import type { Order } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { injectChange } from "@/lib/change";
import { formatMoney } from "@/lib/utils";

/** The cancel button of an order that was not sent yet. Asks before it does it. */
@Component({
  selector: "app-cancel-order",
  imports: [Dialog],
  host: { class: "contents" },
  template: `
    @if (possible()) {
      <button type="button" class="btn btn-outline btn-sm" (click)="open.set(true)">Cancel order</button>
      <dialog appDialog class="dialog" aria-label="Cancel order" [(open)]="open">
        <h2 class="pr-6 text-lg font-semibold">Cancel {{ order().orderNumber }}?</h2>
        <p class="text-sm text-muted-foreground">
          You cannot undo this.
          @if (order().paymentStatus === "COMPLETED") {
            You paid {{ formatMoney(order().totalAmount, order().currency) }}. The refund is not automatic: our team has to
            start it.
          }
        </p>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-outline" (click)="open.set(false)">Keep order</button>
          <button
            type="button"
            class="btn btn-destructive"
            [disabled]="cancel.isPending()"
            (click)="cancel.mutate(order().id)"
          >
            Yes, cancel
          </button>
        </div>
      </dialog>
    }
  `,
})
export class CancelOrder {
  readonly order = input.required<Order>();
  protected readonly formatMoney = formatMoney;
  protected readonly open = signal(false);
  protected readonly possible = computed(() => ["PENDING", "CONFIRMED", "PROCESSING"].includes(this.order().status));
  protected readonly cancel = injectChange({
    send: cancelOrder,
    done: () => "Order cancelled",
    failed: "Failed to cancel",
    reload: [["my-orders"], ["order"]],
    then: () => this.open.set(false),
  });
}
