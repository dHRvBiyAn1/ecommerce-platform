import { Component, computed, input } from "@angular/core";
import type { Payout } from "@/api/payouts";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { formatDate, formatMoney } from "@/lib/utils";

/** Money that was sent to sellers. What is put inside stands left of the search box. */
@Component({
  selector: "app-payout-list",
  imports: [DataTable, TableRow],
  host: { class: "contents" },
  template: `
    <app-data-table
      [columns]="columns()"
      [searchBy]="text"
      [searchPlaceholder]="nameOf() ? 'Search seller or reference' : 'Search reference'"
      [emptyText]="payouts().length ? 'No payout matches.' : 'No payouts yet.'"
    >
      <ng-content />
      <ng-template [appRow]="payouts()" let-p>
        <td>
          <span class="whitespace-nowrap">{{ formatDate(p.paidAt) }}</span>
          <span class="block break-all text-xs text-muted-foreground md:hidden">{{ p.reference }}</span>
        </td>
        @if (nameOf(); as name) {
          <td class="font-medium">{{ name(p.sellerId) }}</td>
        }
        <td class="break-all max-md:hidden">{{ p.reference }}</td>
        <td class="text-right tabular-nums max-md:hidden">{{ p.items }}</td>
        <td class="text-right tabular-nums max-md:hidden">{{ formatMoney(p.commission) }}</td>
        <td class="text-right font-medium tabular-nums">{{ formatMoney(p.amount) }}</td>
      </ng-template>
    </app-data-table>
  `,
})
export class PayoutList {
  readonly payouts = input.required<Payout[]>();
  /** Shows a column with the seller. */
  readonly nameOf = input<(sellerId: string) => string>();
  protected readonly formatDate = formatDate;
  protected readonly formatMoney = formatMoney;
  protected readonly text = (p: Payout) => `${p.reference} ${this.nameOf()?.(p.sellerId) ?? ""}`;
  protected readonly columns = computed((): Column<Payout>[] => {
    const name = this.nameOf();
    return [
      { label: "Paid on", value: (p) => p.paidAt },
      ...(name ? [{ label: "Seller", value: (p: Payout) => name(p.sellerId) }] : []),
      { label: "Bank reference", value: (p) => p.reference, wide: true },
      { label: "Items", value: (p) => p.items, right: true, wide: true },
      { label: "Shop kept", value: (p) => p.commission, right: true, wide: true },
      { label: "Amount", value: (p) => p.amount, right: true },
    ];
  });
}
