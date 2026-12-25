import { Component, computed, input, signal } from "@angular/core";
import { cancelAnyOrder, cancelOrder } from "@/api/orders";
import type { Order } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { injectChange } from "@/lib/change";
import { formatMoney } from "@/lib/utils";
import { auth } from "@/stores/auth";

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
            {{ admin() ? "The customer gets" : "You get" }} back the
            {{ formatMoney(order().totalAmount, order().currency) }} {{ admin() ? "they" : "you" }} paid, usually in 5 to 10
            working days.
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
  /** On the admin page. Elsewhere an admin gets no button. */
  readonly admin = input(false);
  protected readonly formatMoney = formatMoney;
  protected readonly open = signal(false);
  protected readonly possible = computed(
    () => this.admin() === auth.isAdmin() && ["PENDING", "CONFIRMED", "PROCESSING"].includes(this.order().status),
  );
  protected readonly cancel = injectChange({
    send: (id: string) => (this.admin() ? cancelAnyOrder(id) : cancelOrder(id)),
    done: () => "Order cancelled",
    failed: "Failed to cancel",
    reload: [["my-orders"], ["order"], ["admin"]],
    then: () => this.open.set(false),
  });
}
