import { Component, computed } from "@angular/core";
import { LucidePlus } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { addStock, listInventory } from "@/api/inventory";
import type { InventoryItem } from "@/api/types";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { compact } from "@/lib/utils";

const stockStatus = (i: InventoryItem) => {
  if (i.availableQuantity === 0) return "Out of stock";
  return i.quantity <= i.lowStockThreshold ? "Low" : "Healthy";
};
const BADGES = { "Out of stock": "badge-destructive", Low: "badge-warning", Healthy: "badge-success" };

@Component({
  selector: "app-admin-inventory",
  imports: [DataTable, LucidePlus, Spinner, TableRow],
  template: `
    <div class="space-y-8">
      <header>
        <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Operations</p>
        <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight">Inventory</h1>
      </header>

      @if (result.isLoading()) {
        <app-spinner />
      } @else if (items().length === 0) {
        <div class="card p-10 text-center text-sm text-muted-foreground">
          No inventory rows yet. Each product needs an inventory item before it can be reserved.
        </div>
      } @else {
        <app-data-table
          [columns]="columns"
          [searchBy]="sku"
          searchPlaceholder="Search by SKU…"
          emptyText="No inventory rows match your search."
        >
          <ng-template [appRow]="items()" let-i>
            @let status = stockStatus(i);
            <td class="font-mono text-xs">{{ i.sku }}</td>
            <td class="font-mono text-xs">{{ compact(i.quantity) }}</td>
            <td class="font-mono text-xs">{{ compact(i.reservedQuantity) }}</td>
            <td class="font-mono text-xs">{{ compact(i.availableQuantity) }}</td>
            <td class="font-mono text-xs">{{ i.lowStockThreshold }}</td>
            <td>
              <div class="badge" [class]="badges[status]">{{ status }}</div>
            </td>
            <td>
              <form
                class="inline-flex items-center gap-2"
                (submit)="$event.preventDefault(); add(i.productId, amount.valueAsNumber)"
              >
                <input
                  #amount
                  class="input h-9 w-20"
                  type="number"
                  value="10"
                  min="1"
                  [attr.aria-label]="'Quantity to add to ' + i.sku"
                />
                <button type="submit" class="btn btn-outline btn-sm"><svg lucidePlus></svg> Add</button>
              </form>
            </td>
          </ng-template>
        </app-data-table>
      }
    </div>
  `,
})
export class AdminInventoryPage {
  protected readonly compact = compact;
  protected readonly stockStatus = stockStatus;
  protected readonly badges = BADGES;
  protected readonly sku = (i: InventoryItem) => i.sku;
  protected readonly columns: Column<InventoryItem>[] = [
    { label: "SKU", value: this.sku },
    { label: "On hand", value: (i) => i.quantity },
    { label: "Reserved", value: (i) => i.reservedQuantity },
    { label: "Available", value: (i) => i.availableQuantity },
    { label: "Threshold", value: (i) => i.lowStockThreshold },
    { label: "Status", value: stockStatus },
    { label: "Add stock" },
  ];

  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "inventory"],
    queryFn: () => listInventory(0, 200),
  }));
  protected readonly items = computed(() => this.result.data()?.content ?? []);

  private readonly restock = injectChange({
    send: ({ productId, quantity }: { productId: string; quantity: number }) => addStock(productId, quantity),
    done: () => "Stock added",
    failed: "Failed",
    reload: [["admin", "inventory"]],
  });

  protected add(productId: string, quantity: number) {
    if (quantity > 0) this.restock.mutate({ productId, quantity });
  }
}
