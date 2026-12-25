import { Component, computed, input } from "@angular/core";
import { RouterLink } from "@angular/router";
import type { Order } from "@/api/types";
import { ItemReturn } from "@/components/item-return";
import { OrderTotals } from "@/components/order-totals";
import { ProductArt } from "@/components/product-art";
import { formatMoney } from "@/lib/utils";

/** What was bought and what it cost. */
@Component({
  selector: "app-order-receipt",
  imports: [ItemReturn, OrderTotals, ProductArt, RouterLink],
  host: { class: "card block h-fit" },
  template: `
    <ul class="divide-y px-5">
      @for (item of order().items; track item.productId) {
        <li class="flex items-center gap-4 py-4">
          <app-product-art [seed]="item.sku || item.productId" [imageUrl]="item.imageUrl" class="w-16 shrink-0" />
          <div class="min-w-0 flex-1">
            <a [routerLink]="['/products', item.productId]" class="block truncate font-medium hover:underline">{{
              item.productName ?? item.sku
            }}</a>
            <p class="text-sm text-muted-foreground">
              {{ item.quantity }} × {{ formatMoney(item.unitPrice, order().currency) }}
            </p>
            @if (order().status === "DELIVERED") {
              <a [routerLink]="['/products', item.productId]" class="text-sm underline underline-offset-4">Write a review</a>
              <app-item-return class="mt-1" [order]="order()" [item]="item" />
            }
          </div>
          <span class="text-sm font-medium tabular-nums">{{ formatMoney(item.totalPrice, order().currency) }}</span>
        </li>
      }
    </ul>
    <app-order-totals class="border-t p-5" [costs]="costs()" [currency]="order().currency" />
  `,
})
export class OrderReceipt {
  readonly order = input.required<Order>();
  protected readonly formatMoney = formatMoney;
  protected readonly costs = computed(() => {
    const { subtotal, taxAmount, shippingCost, discountAmount, totalAmount } = this.order();
    return { subtotal, tax: taxAmount, shipping: shippingCost, discount: discountAmount, total: totalAmount };
  });
}
