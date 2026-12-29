import { Component, computed, input } from "@angular/core";
import type { Order } from "@/api/types";
import { formatDate, statusLabel } from "@/lib/utils";

const STATUSES = ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED"];

/** How far an order is, with the time of each step we know. */
@Component({
  selector: "app-order-progress",
  host: { class: "block" },
  template: `
    @if (reached() < 0) {
      <p class="rounded-2xl bg-red-500/10 px-5 py-4 text-sm text-red-700 dark:text-red-300">
        <span class="font-medium">{{ statusLabel(order().status) }}</span>
        @if (order().cancelledAt) {
          · {{ formatDate(order().cancelledAt) }}
        }
      </p>
    } @else {
      <ol class="grid gap-4 sm:grid-cols-5 sm:gap-3">
        @for (step of steps(); track step.label) {
          <li class="flex gap-4 sm:block" [attr.aria-current]="$index === reached() ? 'step' : null">
            <span
              class="w-1.5 shrink-0 rounded-full sm:mb-3 sm:block sm:h-1.5 sm:w-full"
              [class]="$index < reached() ? 'bg-primary' : $index === reached() ? 'bg-accent' : 'bg-secondary'"
            ></span>
            <div [class.text-muted-foreground]="$index > reached()">
              <p class="text-sm font-medium">{{ step.label }}</p>
              <p class="text-xs text-muted-foreground">{{ step.at ? formatDate(step.at) : $index > reached() ? "Not yet" : "Done" }}</p>
            </div>
          </li>
        }
      </ol>
      @if (order().trackingNumber) {
        <p class="mt-5 text-sm">
          <span class="text-muted-foreground">Tracking</span>
          <span class="ml-2 select-all break-words font-medium">{{ order().courier }} · {{ order().trackingNumber }}</span>
        </p>
      }
    }
  `,
})
export class OrderProgress {
  readonly order = input.required<Order>();
  protected readonly formatDate = formatDate;
  protected readonly statusLabel = statusLabel;
  /** -1 when the order was stopped. */
  protected readonly reached = computed(() => STATUSES.indexOf(this.order().status));
  protected readonly steps = computed(() => {
    const { createdAt, paidAt, shippedAt, deliveredAt } = this.order();
    return [
      { label: "Placed", at: createdAt },
      { label: "Paid", at: paidAt },
      { label: "Packing", at: undefined },
      { label: "Shipped", at: shippedAt },
      { label: "Delivered", at: deliveredAt },
    ];
  });
}
