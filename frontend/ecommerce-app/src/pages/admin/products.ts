import { Component, computed } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucidePlus, LucideTrash2 } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { deleteProduct, listByApprovalStatus, myProducts, setProductActive } from "@/api/products";
import type { Product } from "@/api/types";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { ProductArt } from "@/components/product-art";
import { Reveal } from "@/components/reveal";
import { injectChange } from "@/lib/change";
import { formatMoney, statusBadge } from "@/lib/utils";
import { auth } from "@/stores/auth";

const LOW_STOCK = 5;

@Component({
  selector: "app-admin-products",
  imports: [DataTable, LucidePlus, LucideTrash2, ProductArt, Reveal, RouterLink, TableRow],
  template: `
    <div class="space-y-8">
      <header appReveal="fade" class="flex items-center justify-between">
        <div>
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Catalog</p>
          <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight">My products</h1>
        </div>
        <a routerLink="/admin/products/new" class="btn btn-accent"><svg lucidePlus></svg> New product</a>
      </header>

      @if (result.isLoading()) {
        <div class="space-y-4 py-4" aria-busy="true">
          <div class="skeleton h-8 w-[250px]"></div>
          <div class="space-y-4 rounded-md border p-4">
            @for (row of [1, 2, 3, 4, 5]; track row) {
              <div class="skeleton h-10"></div>
            }
          </div>
        </div>
      } @else if (products().length === 0) {
        <div class="card p-10 text-center">
          <p class="font-display text-lg">No products yet.</p>
          <p class="mt-2 text-sm text-muted-foreground">List your first item — it goes live in seconds.</p>
          <a routerLink="/admin/products/new" class="btn btn-accent mt-4">Create product</a>
        </div>
      } @else {
        <app-data-table
          [columns]="columns"
          [searchBy]="name"
          searchPlaceholder="Search products by name…"
          emptyText="No products match your search."
        >
          <ng-template [appRow]="products()" let-p>
            <td>
              <a [routerLink]="['/admin/products', p.id]" class="flex items-center gap-3">
                <app-product-art [seed]="p.sku || p.id" [imageUrl]="p.imageUrls?.[0]" class="h-10 w-10" />
                <span class="font-medium hover:text-accent">{{ p.name }}</span>
              </a>
            </td>
            <td class="font-mono text-xs">{{ p.sku }}</td>
            <td class="font-mono text-xs">{{ formatMoney(p.price) }}</td>
            <td>
              @if (p.stockQuantity <= 0) {
                <div class="badge badge-destructive font-mono text-[10px] uppercase tracking-wider">Out of stock</div>
              } @else if (p.stockQuantity <= lowStock) {
                <div class="badge badge-warning font-mono text-[10px] uppercase tracking-wider">
                  Low · {{ p.stockQuantity }}
                </div>
              } @else {
                <div class="badge badge-success font-mono text-[10px] uppercase tracking-wider">
                  In stock · {{ p.stockQuantity }}
                </div>
              }
            </td>
            <td>
              <div class="badge" [class]="p.active ? 'badge-success' : 'badge-secondary'">
                {{ p.active ? "Active" : "Inactive" }}
              </div>
            </td>
            <td>
              @if (p.approvalStatus) {
                <div class="badge" [class]="statusBadge(p.approvalStatus)">{{ p.approvalStatus }}</div>
              } @else {
                <span class="text-xs text-muted-foreground">—</span>
              }
            </td>
            <td>
              <div class="inline-flex items-center gap-2">
                <button
                  type="button"
                  class="btn btn-outline btn-sm"
                  [disabled]="toggle.isPending()"
                  (click)="toggle.mutate(p)"
                >
                  {{ p.active ? "Deactivate" : "Activate" }}
                </button>
                <a [routerLink]="['/admin/products', p.id]" class="btn btn-ghost btn-sm">Edit</a>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  aria-label="Delete product"
                  [disabled]="remove.isPending()"
                  (click)="remove.mutate(p.id)"
                >
                  <svg lucideTrash2 class="text-destructive"></svg>
                </button>
              </div>
            </td>
          </ng-template>
        </app-data-table>
      }
    </div>
  `,
})
export class AdminProductsPage {
  protected readonly lowStock = LOW_STOCK;
  protected readonly formatMoney = formatMoney;
  protected readonly statusBadge = statusBadge;
  protected readonly name = (p: Product) => p.name;
  protected readonly columns: Column<Product>[] = [
    { label: "Product", value: this.name },
    { label: "SKU", value: (p) => p.sku },
    { label: "Price", value: (p) => p.price },
    { label: "Stock", value: (p) => p.stockQuantity },
    { label: "State", value: (p) => p.active },
    { label: "Approval", value: (p) => p.approvalStatus },
    { label: "" },
  ];

  // Admins need deactivated products too, which the public list hides.
  // Pending and rejected ones are on the approvals page.
  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "my-products", auth.isAdmin() ? "all" : "mine"],
    queryFn: () => (auth.isAdmin() ? listByApprovalStatus("APPROVED", { size: 200 }) : myProducts({ size: 200 })),
  }));
  protected readonly products = computed(() => this.result.data()?.content ?? []);

  protected readonly remove = injectChange({
    send: deleteProduct,
    done: () => "Product deactivated",
    failed: "Delete failed",
    reload: [["admin", "my-products"]],
  });
  protected readonly toggle = injectChange({
    send: (p: Product) => setProductActive(p.id, !p.active),
    done: (p) => `Product ${p.active ? "activated" : "deactivated"}`,
    failed: "Failed to toggle",
    reload: [["admin", "my-products"]],
  });
}
