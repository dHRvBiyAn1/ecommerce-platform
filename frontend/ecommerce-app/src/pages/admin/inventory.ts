import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucidePlus } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { addStock, listInventory } from "@/api/inventory";
import type { InventoryItem } from "@/api/types";
import { AdminHeader } from "@/components/admin-header";
import { type Column, DataTable, TableRow, TableSkeleton } from "@/components/data-table";
import { StatCard } from "@/components/stat-card";
import { injectChange } from "@/lib/change";
import { compact } from "@/lib/utils";

const stockStatus = (i: InventoryItem) => {
  if (i.availableQuantity === 0) return "Out of stock";
  return i.quantity <= i.lowStockThreshold ? "Low" : "Healthy";
};
const BADGES = { "Out of stock": "badge-destructive", Low: "badge-warning", Healthy: "badge-success" };

@Component({
  selector: "app-admin-inventory",
  imports: [AdminHeader, DataTable, LucidePlus, RouterLink, StatCard, TableRow, TableSkeleton],
  template: `
    <app-admin-header title="Inventory" />
    @if (result.isLoading()) {
      <app-table-skeleton [cards]="3" />
    } @else {
      <div class="stagger grid grid-cols-3 gap-3 [@media(min-width:768px)_and_(max-height:639px)]:order-last [@media(min-width:768px)_and_(max-height:639px)]:mt-4">
        <app-stat-card label="Units on hand" [value]="compact(units())" [hint]="compact(reserved()) + ' reserved'" />
        <app-stat-card label="Low stock" [value]="only('Low').length" hint="at or under the limit" />
        <app-stat-card label="Out of stock" [value]="only('Out of stock').length" hint="cannot be sold" />
      </div>
      <app-data-table
        class="mt-4"
        [columns]="columns"
        [searchBy]="sku"
        searchPlaceholder="Search by SKU"
        [emptyText]="items().length ? 'Nothing here.' : 'No products with stock yet.'"
      >
        <div class="flex gap-1.5" role="group" aria-label="Stock status">
          @for (s of filters; track s) {
            <button type="button" class="chip" [attr.aria-pressed]="filter() === s" (click)="filter.set(s)">
              {{ s }} <span class="tabular-nums opacity-60">{{ only(s).length }}</span>
            </button>
          }
        </div>
        <ng-template [appRow]="only(filter())" let-i>
          @let status = stockStatus(i);
          <td>
            <a [routerLink]="['/admin/products', i.productId]" class="whitespace-nowrap font-medium hover:underline">{{ i.sku }}</a>
            <span class="mt-0.5 block text-xs md:hidden">
              {{ i.availableQuantity }} available <span class="badge ml-1" [class]="badges[status]">{{ status }}</span>
            </span>
          </td>
          <td class="text-right tabular-nums max-md:hidden">{{ i.quantity }}</td>
          <td class="text-right tabular-nums max-md:hidden">{{ i.reservedQuantity }}</td>
          <td class="text-right font-medium tabular-nums max-md:hidden">{{ i.availableQuantity }}</td>
          <td class="text-right tabular-nums text-muted-foreground max-md:hidden">{{ i.lowStockThreshold }}</td>
          <td class="max-md:hidden"><span class="badge" [class]="badges[status]">{{ status }}</span></td>
          <td>
            <form class="flex items-center justify-end gap-2" (submit)="$event.preventDefault(); add(i.productId, amount.valueAsNumber)">
              <input #amount class="input h-9 w-20 max-sm:w-16 max-sm:px-2" type="number" value="10" min="1" [attr.aria-label]="'Units to add to ' + i.sku" />
              <button type="submit" class="btn btn-outline btn-sm" [disabled]="restock.isPending()"><svg lucidePlus class="max-sm:hidden"></svg> Add</button>
            </form>
          </td>
        </ng-template>
      </app-data-table>
    }
  `,
})
export class AdminInventoryPage {
  protected readonly compact = compact;
  protected readonly stockStatus = stockStatus;
  protected readonly badges = BADGES;
  protected readonly filters = ["All", "Healthy", "Low", "Out of stock"] as const;
  protected readonly filter = signal<(typeof this.filters)[number]>("All");
  protected readonly sku = (i: InventoryItem) => i.sku;
  protected readonly columns: Column<InventoryItem>[] = [
    { label: "SKU", value: this.sku },
    { label: "On hand", value: (i) => i.quantity, right: true, wide: true },
    { label: "Reserved", value: (i) => i.reservedQuantity, right: true, wide: true },
    { label: "Available", value: (i) => i.availableQuantity, right: true, wide: true },
    { label: "Low at", value: (i) => i.lowStockThreshold, right: true, wide: true },
    { label: "Status", value: stockStatus, wide: true },
    { label: "Add stock", right: true },
  ];

  // shortcut: the first 200 products, let the server filter and page when there are more
  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "inventory"],
    queryFn: () => listInventory(0, 200),
  }));
  protected readonly items = computed(() => this.result.data()?.content ?? []);

  protected readonly units = computed(() => this.items().reduce((sum, i) => sum + i.quantity, 0));
  protected readonly reserved = computed(() => this.items().reduce((sum, i) => sum + i.reservedQuantity, 0));
  protected only(status: (typeof this.filters)[number]) {
    return this.items().filter((i) => status === "All" || stockStatus(i) === status);
  }

  protected readonly restock = injectChange({
    send: ({ productId, quantity }: { productId: string; quantity: number }) => addStock(productId, quantity),
    done: () => "Stock added",
    failed: "Failed",
    reload: [["admin"], ["product"], ["products"]],
  });

  protected add(productId: string, quantity: number) {
    if (quantity > 0) this.restock.mutate({ productId, quantity });
  }
}
