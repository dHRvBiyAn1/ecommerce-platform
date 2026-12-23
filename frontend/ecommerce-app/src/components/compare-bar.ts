import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideArrowRight, LucideX } from "@lucide/angular";
import type { Product } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { ProductArt } from "@/components/product-art";
import { formatMoney } from "@/lib/utils";
import { compare } from "@/stores/compare";

const ROWS: { label: string; value: (p: Product) => string | undefined }[] = [
  { label: "Price", value: (p) => formatMoney(p.price) },
  { label: "Rating", value: (p) => (p.ratingCount ? `${p.ratingAverage?.toFixed(1)} (${p.ratingCount})` : "No reviews") },
  { label: "Brand", value: (p) => p.attributes?.brand },
  { label: "Material", value: (p) => p.attributes?.material },
  { label: "Colour", value: (p) => p.attributes?.colours?.join(", ") },
  { label: "Features", value: (p) => p.attributes?.features?.join(", ") },
  { label: "Stock", value: (p) => (p.stockQuantity > 0 ? `${p.stockQuantity} in stock` : "Sold out") },
  { label: "Delivery", value: (p) => (p.attributes?.shipsFast ? "Ships in 2 days" : undefined) },
];

/** Rises from the bottom as soon as a product is picked, and opens the table that shows them side by side. */
@Component({
  selector: "app-compare-bar",
  imports: [Dialog, LucideArrowRight, LucideX, ProductArt, RouterLink],
  template: `
    @if (items().length > 0) {
      <div class="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 md:bottom-6">
        <div
          class="pointer-events-auto flex items-center gap-3 rounded-full bg-[#0C0F19] py-2 pl-3 pr-2 text-sm text-white shadow-2xl ring-1 ring-white/10 duration-300 animate-in fade-in slide-in-from-bottom-8"
        >
          <div class="flex -space-x-2">
            @for (p of items(); track p.id) {
              <app-product-art
                [seed]="p.sku || p.id"
                [category]="p.categoryId"
                [imageUrl]="p.imageUrls?.[0]"
                class="size-8 !rounded-full ring-2 ring-[#0C0F19] duration-200 animate-in zoom-in-50"
              />
            }
          </div>
          <span class="whitespace-nowrap font-medium" role="status">{{ items().length }} selected</span>
          <span class="hidden whitespace-nowrap text-xs text-white/60 sm:inline">{{ hint() }}</span>
          <button type="button" class="btn btn-accent btn-sm" [disabled]="items().length < 2" (click)="open.set(true)">
            Compare <svg lucideArrowRight></svg>
          </button>
          <button
            type="button"
            class="grid size-8 place-items-center rounded-full hover:bg-white/10"
            aria-label="Clear comparison"
            (click)="compare.clear()"
          >
            <svg lucideX class="size-4"></svg>
          </button>
        </div>
      </div>
    }

    <dialog appDialog class="dialog max-w-4xl" aria-label="Compare products" [(open)]="open">
      <h2 class="text-lg font-semibold tracking-tight">Compare products</h2>
      <div class="mt-4 max-h-[70vh] overflow-auto">
        <table class="w-full text-left text-sm">
          <thead>
            <tr>
              <td class="min-w-24"></td>
              @for (p of items(); track p.id) {
                <th scope="col" class="min-w-40 p-3 align-top font-medium">
                  <app-product-art [seed]="p.sku || p.id" ratio="wide" [category]="p.categoryId" [imageUrl]="p.imageUrls?.[0]" class="max-w-36" />
                  <a [routerLink]="['/products', p.id]" class="mt-2 block hover:underline" (click)="open.set(false)">{{ p.name }}</a>
                  <button type="button" class="mt-1 text-xs font-normal text-muted-foreground underline" (click)="remove(p)">
                    Remove
                  </button>
                </th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of rows; track row.label) {
              <tr class="border-t">
                <th scope="row" class="p-3 pl-0 font-normal text-muted-foreground">{{ row.label }}</th>
                @for (p of items(); track p.id) {
                  <td class="p-3">{{ row.value(p) || "—" }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
    </dialog>
  `,
})
export class CompareBar {
  protected readonly compare = compare;
  protected readonly items = compare.items;
  protected readonly rows = ROWS;
  protected readonly open = signal(false);
  protected readonly hint = computed(() => {
    if (compare.isFull()) return "That is the most you can compare";
    return this.items().length === 1 ? "Add one more to compare" : "Ready to compare";
  });

  protected remove(product: Product) {
    compare.toggle(product);
    if (this.items().length < 2) this.open.set(false);
  }
}
