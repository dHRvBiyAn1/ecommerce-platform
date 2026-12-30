import { Component, computed, input, linkedSignal, output } from "@angular/core";
import { updateOrderStatus } from "@/api/orders";
import type { Order } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";

/** Marks an order as shipped. When it is shipped already, this corrects the courier and the tracking number. */
@Component({
  selector: "app-ship-dialog",
  imports: [Dialog, Field, Spinner],
  template: `
    <dialog appDialog class="dialog" [attr.aria-label]="heading()" [open]="true" (openChange)="$event || closed.emit()">
      <div class="space-y-1.5">
        <h2 class="pr-6 text-lg font-semibold">{{ heading() }}</h2>
        <p class="text-sm text-muted-foreground">
          {{ order().orderNumber }}: the customer sees this and gets a message.
          @if (!corrects()) {
            Leave both empty if you deliver yourself.
          }
        </p>
      </div>
      <form class="space-y-4" (submit)="ship($event)">
        <app-field label="Courier">
          <input
            class="input"
            autocomplete="off"
            maxlength="60"
            list="couriers"
            [value]="courier()"
            (input)="courier.set($any($event.target).value)"
          />
        </app-field>
        <datalist id="couriers">
          @for (name of ["Blue Dart", "Delhivery", "DTDC", "India Post"]; track name) {
            <option [value]="name"></option>
          }
        </datalist>
        <app-field label="Tracking number" [error]="number() && !numberFits() ? '4 to 40 letters, digits or dashes' : undefined">
          <input class="input" autocomplete="off" [value]="typed()" (input)="typed.set($any($event.target).value)" />
        </app-field>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-outline" [disabled]="update.isPending()" (click)="closed.emit()">Cancel</button>
          <button type="submit" class="btn btn-primary" [disabled]="update.isPending() || !ready()">
            @if (update.isPending()) {
              <app-spinner />
            } @else {
              {{ corrects() ? "Save" : "Mark as shipped" }}
            }
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class ShipDialog {
  readonly order = input.required<Order>();
  readonly closed = output();

  protected readonly corrects = computed(() => this.order().status === "SHIPPED");
  protected readonly heading = computed(() => (this.corrects() ? "Tracking" : "Ship this order"));
  protected readonly courier = linkedSignal(() => this.order().courier ?? "");
  protected readonly typed = linkedSignal(() => this.order().trackingNumber ?? "");
  /** Couriers print the number in groups. */
  protected readonly number = computed(() => this.typed().replace(/\s/g, ""));
  protected readonly numberFits = computed(() => /^[A-Za-z0-9-]{4,40}$/.test(this.number()));
  protected readonly ready = computed(() => {
    const none = !this.courier().trim() && !this.number();
    return none ? !this.corrects() : Boolean(this.courier().trim()) && this.numberFits();
  });

  protected readonly update = injectChange({
    send: (tracking?: { courier: string; trackingNumber: string }) =>
      updateOrderStatus(this.order().id, "SHIPPED", tracking),
    done: () => (this.corrects() ? "Tracking saved" : "Status updated"),
    failed: "Update failed",
    reload: [["admin"], ["order"]],
    then: () => this.closed.emit(),
  });

  protected ship(event: Event) {
    event.preventDefault();
    if (!this.ready() || this.update.isPending()) return;
    const courier = this.courier().trim();
    this.update.mutate(courier ? { courier, trackingNumber: this.number() } : undefined);
  }
}
