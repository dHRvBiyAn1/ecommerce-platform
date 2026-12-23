import { Component, computed } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideHeart } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { listCategories } from "@/api/products";
import { CompareBar } from "@/components/compare-bar";
import { ProductCard } from "@/components/product-card";
import { seo } from "@/lib/seo";
import { saved } from "@/stores/saved";

@Component({
  selector: "app-saved",
  imports: [CompareBar, LucideHeart, ProductCard, RouterLink],
  template: `
    <h1 class="text-3xl font-semibold">
      Saved <span class="text-sm font-normal tracking-normal text-muted-foreground">{{ items().length }} {{ items().length === 1 ? "product" : "products" }}</span>
    </h1>
    <div class="stagger mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 lg:grid-cols-3">
      @for (p of items(); track p.id) {
        <app-product-card [product]="p" [category]="names().get(p.categoryId)" />
      } @empty {
        <div class="card col-span-full p-10 text-center">
          <svg lucideHeart class="mx-auto size-6 text-muted-foreground"></svg>
          <p class="mt-3 font-medium">Nothing saved yet</p>
          <p class="mt-1 text-sm text-muted-foreground">Tap the heart on a product to keep it here.</p>
          <a routerLink="/products" class="btn btn-primary mt-5">Browse products</a>
        </div>
      }
    </div>
    <app-compare-bar />
  `,
})
export class SavedPage {
  protected readonly items = saved.items;
  private readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));
  protected readonly names = computed(() => new Map(this.categories.data()?.map((c) => [c.id, c.name])));

  constructor() {
    seo({ title: "Saved products", noindex: true });
  }
}
