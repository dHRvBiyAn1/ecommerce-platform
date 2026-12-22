import { Tab, TabContent, TabList, TabPanel, Tabs } from "@angular/aria/tabs";
import { Component, inject, input, model, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import {
  LucideChevronLeft,
  LucideHeart,
  LucideShieldCheck,
  LucideShoppingBag,
  LucideTruck,
} from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getProduct } from "@/api/products";
import type { Product } from "@/api/types";
import { ProductArt } from "@/components/product-art";
import { Reveal } from "@/components/reveal";
import { toast } from "@/components/toaster";
import { seo } from "@/lib/seo";
import { errorMessage, formatMoney } from "@/lib/utils";
import { cart } from "@/stores/cart";

@Component({
  selector: "app-qty-stepper",
  host: { class: "inline-flex items-center rounded-md border", role: "group", "aria-label": "Quantity" },
  template: `
    <button
      type="button"
      aria-label="Decrement quantity"
      class="text-lg disabled:opacity-50"
      [class]="compact() ? 'px-2 py-1' : 'px-3 py-2'"
      [disabled]="qty() <= 1"
      (click)="qty.set(qty() - 1)"
    >
      −
    </button>
    <span
      class="min-w-[2ch] text-center font-mono text-sm"
      [class]="compact() ? 'px-1' : 'px-2'"
      aria-live="polite"
      >{{ qty() }}</span
    >
    <button
      type="button"
      aria-label="Increment quantity"
      class="text-lg disabled:opacity-50"
      [class]="compact() ? 'px-2 py-1' : 'px-3 py-2'"
      [disabled]="qty() >= max()"
      (click)="qty.set(qty() + 1)"
    >
      +
    </button>
  `,
})
export class QtyStepper {
  readonly qty = model.required<number>();
  readonly max = input.required<number>();
  readonly compact = input(false);
}

@Component({
  selector: "app-product-detail",
  imports: [
    LucideChevronLeft,
    LucideHeart,
    LucideShieldCheck,
    LucideShoppingBag,
    LucideTruck,
    ProductArt,
    QtyStepper,
    Reveal,
    RouterLink,
    Tab,
    TabContent,
    TabList,
    TabPanel,
    Tabs,
  ],
  template: `
    @if (product.isLoading()) {
      <div class="container pb-28 pt-6 sm:py-12 md:pb-16">
        <div class="skeleton h-4 w-32"></div>
        <div class="mt-4 grid gap-8 sm:mt-6 lg:grid-cols-2 lg:gap-12">
          <div class="grid grid-cols-2 gap-3">
            <div class="skeleton col-span-2 aspect-[3/4] w-full rounded-xl"></div>
            <div class="skeleton aspect-square w-full rounded-xl"></div>
            <div class="skeleton aspect-square w-full rounded-xl"></div>
          </div>
          <div class="space-y-6">
            <div class="space-y-2">
              <div class="skeleton h-4 w-24"></div>
              <div class="skeleton h-12 w-3/4"></div>
            </div>
            <div class="flex gap-4">
              <div class="skeleton h-8 w-24"></div>
              <div class="skeleton h-8 w-24"></div>
            </div>
            <div class="space-y-2">
              <div class="skeleton h-4 w-full"></div>
              <div class="skeleton h-4 w-full"></div>
              <div class="skeleton h-4 w-2/3"></div>
            </div>
            <div class="flex gap-4">
              <div class="skeleton h-12 w-32"></div>
              <div class="skeleton h-12 flex-1"></div>
              <div class="skeleton h-12 w-12"></div>
            </div>
          </div>
        </div>
      </div>
    } @else if (product.data(); as p) {
      <div class="container pb-28 pt-6 sm:py-12 md:pb-16">
        <a
          routerLink="/products"
          class="inline-flex items-center gap-1 text-xs uppercase tracking-[0.18em] text-muted-foreground hover:text-accent"
        >
          <svg lucideChevronLeft class="h-3 w-3"></svg> Back to catalog
        </a>

        <div class="mt-4 grid gap-8 sm:mt-6 lg:grid-cols-2 lg:gap-12">
          <div appReveal="slide-right">
            <div class="grid grid-cols-2 gap-3">
              <app-product-art [seed]="p.sku" ratio="portrait" class="col-span-2" [label]="p.name" />
              <app-product-art [seed]="p.sku + '-a'" />
              <app-product-art [seed]="p.sku + '-b'" />
            </div>
          </div>

          <div appReveal="slide-left">
            <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">SKU · {{ p.sku }}</p>
            <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
              {{ p.name }}
            </h1>
            <div class="mt-4 flex flex-wrap items-center gap-3">
              <span class="font-mono text-2xl">{{ formatMoney(p.price) }}</span>
              @if (p.stockQuantity <= 0) {
                <div class="badge badge-destructive">Sold out</div>
              } @else if (p.stockQuantity < 5) {
                <div class="badge badge-warning">Only {{ p.stockQuantity }} left</div>
              } @else {
                <div class="badge badge-success">In stock</div>
              }
            </div>

            <p class="mt-6 max-w-prose text-balance text-muted-foreground">{{ p.description }}</p>

            <div class="mt-8 hidden flex-wrap items-center gap-3 md:flex">
              <app-qty-stepper [(qty)]="qty" [max]="p.stockQuantity" />
              <button
                type="button"
                class="btn btn-accent btn-lg min-w-[12rem] flex-1"
                [disabled]="p.stockQuantity <= 0"
                (click)="addToCart(p)"
              >
                <svg lucideShoppingBag></svg>
                {{ p.stockQuantity > 0 ? "Add to cart" : "Sold out" }}
              </button>
              <button type="button" class="btn btn-outline btn-lg" aria-label="Save to wishlist">
                <svg lucideHeart></svg>
              </button>
            </div>

            <div class="mt-6 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2 md:mt-8">
              <div class="inline-flex items-center gap-2 rounded-md border bg-secondary px-3 py-2">
                <svg lucideTruck class="h-4 w-4 text-accent"></svg> Free shipping over ₹499
              </div>
              <div class="inline-flex items-center gap-2 rounded-md border bg-secondary px-3 py-2">
                <svg lucideShieldCheck class="h-4 w-4 text-accent"></svg> 30-day returns
              </div>
            </div>

            <div class="separator my-8 md:my-10"></div>

            <div ngTabs>
              <div ngTabList class="tabs-list" selectedTab="details">
                <button type="button" ngTab value="details" class="tab">Details</button>
                <button type="button" ngTab value="shipping" class="tab">Shipping</button>
                <button type="button" ngTab value="returns" class="tab">Returns</button>
              </div>
              <div ngTabPanel value="details" class="tab-panel">
                <ng-template ngTabContent>
                  <p>{{ p.description }}</p>
                  <ul class="mt-3 list-disc pl-5 text-sm text-muted-foreground">
                    <li>
                      Seller id: <span class="font-mono">{{ p.sellerId }}</span>
                    </li>
                    <li>
                      Category: <span class="font-mono">{{ p.categoryId }}</span>
                    </li>
                  </ul>
                </ng-template>
              </div>
              <div ngTabPanel value="shipping" class="tab-panel text-sm text-muted-foreground">
                <ng-template ngTabContent
                  >Standard shipping in 3–5 business days. Free over ₹499. We carbon-offset all parcels.</ng-template
                >
              </div>
              <div ngTabPanel value="returns" class="tab-panel text-sm text-muted-foreground">
                <ng-template ngTabContent
                  >30-day returns. Original packaging encouraged but not required.</ng-template
                >
              </div>
            </div>
          </div>
        </div>

        <div
          class="fixed inset-x-0 bottom-14 z-30 border-t bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur supports-[backdrop-filter]:bg-background/85 md:hidden"
        >
          <div class="flex items-center gap-3">
            <div class="min-w-0">
              <p class="truncate font-display text-sm font-semibold tracking-tight">{{ p.name }}</p>
              <p class="font-mono text-xs">{{ formatMoney(p.price) }}</p>
            </div>
            <div class="ml-auto flex items-center gap-2">
              <app-qty-stepper [(qty)]="qty" [max]="p.stockQuantity" [compact]="true" />
              <button
                type="button"
                class="btn btn-accent"
                [disabled]="p.stockQuantity <= 0"
                (click)="addToCart(p)"
              >
                <svg lucideShoppingBag></svg> Add
              </button>
            </div>
          </div>
        </div>
      </div>
    } @else {
      <div class="container py-24 text-center">
        <p class="font-display text-2xl">This product is no longer available.</p>
        <a routerLink="/products" class="btn btn-outline mt-6">Back to catalog</a>
      </div>
    }
  `,
})
export class ProductDetailPage {
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  protected readonly qty = signal(1);
  protected readonly formatMoney = formatMoney;
  protected readonly product = injectQuery(() => ({
    queryKey: ["product", this.id()],
    queryFn: () => getProduct(this.id()),
  }));

  constructor() {
    seo(() => {
      const p = this.product.data();
      if (p) return { title: p.name, description: p.description.slice(0, 155) };
      return this.product.isError() ? { title: "Product not found", noindex: true } : {};
    });
  }

  protected async addToCart(product: Product) {
    try {
      await cart.add(product, this.qty());
      toast.success(`${product.name} added to cart`, {
        action: { label: "View cart", onClick: () => void this.router.navigateByUrl("/cart") },
      });
    } catch (err) {
      toast.error(errorMessage(err, "Failed to add to cart. Please try again."));
    }
  }
}
