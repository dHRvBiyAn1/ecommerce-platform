import { Component, input } from "@angular/core";

/** The shape of a list of orders or returns while it loads. */
@Component({
  selector: "app-order-list-skeleton",
  host: { class: "block space-y-4" },
  template: `
    <p class="sr-only" role="status">Loading…</p>
    @for (_ of [1, 2, 3, 4, 5]; track $index) {
      <div class="skeleton rounded-2xl" [class]="height()"></div>
    }
  `,
})
export class OrderListSkeleton {
  readonly height = input("h-14");
}

/** The shape of an order page while it loads. */
@Component({
  selector: "app-order-skeleton",
  host: { class: "block space-y-5" },
  template: `
    <p class="sr-only" role="status">Loading…</p>
    <div class="skeleton h-72 rounded-2xl sm:h-28"></div>
    <div class="grid gap-5 xl:grid-cols-[1fr_18rem]">
      <div class="skeleton h-96 rounded-2xl"></div>
      <div class="skeleton h-72 rounded-2xl"></div>
    </div>
  `,
})
export class OrderSkeleton {}
