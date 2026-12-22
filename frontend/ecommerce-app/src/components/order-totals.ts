import { Component } from "@angular/core";
import { formatMoney } from "@/lib/utils";
import { cart } from "@/stores/cart";

/** Price lines of the bag. Content between the tags goes above the total. */
@Component({
  selector: "app-order-totals",
  host: { class: "block space-y-4 text-sm" },
  template: `
    <div class="flex items-center justify-between">
      <span class="text-muted-foreground">Subtotal</span>
      <span class="font-mono text-muted-foreground">{{ formatMoney(totals().subtotal) }}</span>
    </div>
    <div class="flex items-center justify-between">
      <span class="text-muted-foreground">GST (18%)</span>
      <span class="font-mono text-muted-foreground">{{ formatMoney(totals().tax) }}</span>
    </div>
    <div class="flex items-center justify-between">
      <span class="text-muted-foreground">Shipping</span>
      @if (totals().shipping === 0) {
        <span class="font-mono text-emerald-600">Free</span>
      } @else {
        <span class="font-mono text-muted-foreground">{{ formatMoney(totals().shipping) }}</span>
      }
    </div>
    @if (totals().discount > 0) {
      <div class="flex items-center justify-between">
        <span class="text-muted-foreground">Discount</span>
        <span class="font-mono text-emerald-600">-{{ formatMoney(totals().discount) }}</span>
      </div>
    }
    <div class="separator"></div>
    <ng-content />
    <div class="flex items-center justify-between text-base font-semibold">
      <span class="text-muted-foreground">Total</span>
      <span class="font-mono">{{ formatMoney(totals().total) }}</span>
    </div>
  `,
})
export class OrderTotals {
  protected readonly totals = cart.totals;
  protected readonly formatMoney = formatMoney;
}
