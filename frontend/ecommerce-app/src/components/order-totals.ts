import { Component, computed, input } from "@angular/core";
import { formatMoney } from "@/lib/utils";
import { cart } from "@/stores/cart";

export interface Costs {
  subtotal: number;
  tax: number;
  shipping: number;
  discount: number;
  total: number;
}

/** Price lines of the cart, or of the given costs. Content between the tags goes above the total. */
@Component({
  selector: "app-order-totals",
  host: { class: "block space-y-3 text-sm tabular-nums" },
  template: `
    @for (row of rows(); track row[0]) {
      <div class="flex items-center justify-between">
        <span class="text-muted-foreground">{{ row[0] }}</span>
        <span [class.text-emerald-600]="row[1] <= 0">{{ row[1] === 0 ? "Free" : formatMoney(row[1], currency()) }}</span>
      </div>
    }
    <ng-content />
    <div class="flex items-center justify-between border-t pt-4 text-base font-semibold">
      <span>Total</span>
      <span class="text-xl tracking-tight">{{ formatMoney(totals().total, currency()) }}</span>
    </div>
  `,
})
export class OrderTotals {
  readonly costs = input<Costs>();
  readonly currency = input("INR");
  protected readonly formatMoney = formatMoney;
  protected readonly totals = computed(() => this.costs() ?? cart.totals());
  protected readonly rows = computed(() => {
    const { subtotal, tax, shipping, discount } = this.totals();
    const rows: [string, number][] = [["Subtotal", subtotal], ["GST (18%)", tax], ["Shipping", shipping]];
    return discount > 0 ? [...rows, ["Discount", -discount] as [string, number]] : rows;
  });
}
