import { Component, computed } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideArrowRight, LucideChevronRight, LucideStore } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { browseProducts, getProductFacets, listCategories } from "@/api/products";
import type { Product } from "@/api/types";
import { ProductArt } from "@/components/product-art";
import { ProductCard, ProductCardSkeleton } from "@/components/product-card";
import { mayOpen } from "@/lib/menus";
import { seo } from "@/lib/seo";
import { formatMoney } from "@/lib/utils";
import { FREE_SHIPPING } from "@/stores/cart";

@Component({
  selector: "app-home",
  imports: [LucideArrowRight, LucideChevronRight, LucideStore, ProductArt, ProductCard, ProductCardSkeleton, RouterLink],
  template: `
    <div class="container space-y-14 [&>*]:reveal pt-4 md:space-y-20 md:pt-6">
      <section class="grid gap-8 overflow-hidden rounded-3xl bg-secondary p-6 md:p-10 lg:grid-cols-[1.1fr_1fr] lg:p-14">
        <div class="stagger flex flex-col items-start justify-center">
          <h1 class="text-balance text-4xl font-semibold leading-[1.05] sm:text-5xl lg:text-6xl">
            Considered things from independent sellers
          </h1>
          <p class="mt-5 max-w-md text-pretty text-muted-foreground md:text-lg">
            Clothes, bags, home and kitchen goods, made by people who care how they are made.
          </p>
          <div class="mt-8 flex flex-wrap gap-3">
            <a routerLink="/products" class="btn btn-primary btn-lg">Shop all <svg lucideArrowRight></svg></a>
            <a routerLink="/products" [queryParams]="{ onSale: true }" class="btn btn-outline btn-lg">See the deals</a>
          </div>
          @if (numbers(); as n) {
            <dl class="mt-10 flex flex-wrap gap-x-8 gap-y-4">
              @for (fact of n; track fact.label) {
                <div class="flex flex-col-reverse">
                  <dt class="text-xs text-muted-foreground">{{ fact.label }}</dt>
                  <dd class="text-2xl font-semibold tabular-nums tracking-tight">{{ fact.value }}</dd>
                </div>
              }
            </dl>
          } @else if (facets.isPending()) {
            <div class="skeleton mt-10 h-12 w-72 max-w-full" aria-hidden="true"></div>
          }
        </div>

        <div class="stagger grid grid-cols-2 gap-3 md:gap-4" aria-label="New products">
          @for (p of fresh().slice(0, 4); track p.id) {
            <a
              [routerLink]="['/products', p.id]"
              class="group relative rounded-2xl"
              [attr.data-photo]="p.id"
              [class]="$index % 2 ? 'lg:translate-y-6' : 'lg:-translate-y-2'"
            >
              <app-product-art
                class="!rounded-2xl"
                ratio="wide"
                [seed]="p.sku"
                [category]="p.categoryId"
                [imageUrl]="p.imageUrls?.[0]"
              />
              <span
                class="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-medium text-[#0C0F19] shadow-sm"
              >
                <span class="truncate">{{ p.name }}</span>
                <span class="hidden tabular-nums sm:inline">{{ formatMoney(p.price) }}</span>
              </span>
            </a>
          } @empty {
            @if (newest.isPending()) {
              @for (i of [1, 2, 3, 4]; track i) {
                <div class="skeleton aspect-[11/10] rounded-2xl"></div>
              }
            }
          }
        </div>
      </section>

      @if (tiles().length) {
        <section aria-labelledby="categories">
          <h2 id="categories" class="text-2xl font-semibold">Shop by category</h2>
          <div class="stagger mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
            @for (c of tiles(); track c.id) {
              <a
                routerLink="/products"
                [queryParams]="{ category: c.id }"
                class="group card flex items-center gap-3 p-3 transition-colors hover:border-foreground/40 active:scale-[0.99]"
              >
                <app-product-art class="w-14 shrink-0 [&_svg]:w-6" [seed]="c.id" [category]="c.id" [imageUrl]="c.imageUrl" />
                <span class="min-w-0">
                  <span class="block truncate text-sm font-medium">{{ c.name }}</span>
                  @if (c.count) {
                    <span class="text-xs tabular-nums text-muted-foreground"
                      >{{ c.count }} {{ c.count === 1 ? "product" : "products" }}</span
                    >
                  }
                </span>
              </a>
            }
          </div>
        </section>
      } @else if (categories.isPending()) {
        <div aria-hidden="true">
          <div class="skeleton h-8 w-52"></div>
          <div class="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
            @for (i of [1, 2, 3, 4, 5, 6, 7, 8]; track i) {
              <div class="skeleton h-[5.125rem] rounded-2xl"></div>
            }
          </div>
        </div>
      }

      @for (shelf of shelves(); track shelf.title) {
        <section [attr.aria-label]="shelf.title">
          <div class="flex items-end justify-between gap-4">
            <h2 class="text-2xl font-semibold">{{ shelf.title }}</h2>
            <a
              routerLink="/products"
              [queryParams]="shelf.query"
              class="flex items-center gap-1 text-sm font-medium hover:underline"
              >View all <svg lucideChevronRight class="size-4"></svg
            ></a>
          </div>
          <div class="stagger mt-6 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-x-5">
            @for (p of shelf.products; track p.id) {
              <app-product-card [product]="p" [category]="names().get(p.categoryId)" />
            } @empty {
              @for (i of shelf.places; track i) {
                <app-product-card-skeleton />
              }
            }
          </div>
        </section>
      }

      @if (newest.isError()) {
        <p class="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          The products could not be loaded.
          <button type="button" class="underline underline-offset-4" (click)="newest.refetch()">Try again</button>
        </p>
      } @else if (newest.isSuccess() && !fresh().length) {
        <p class="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">There are no products yet.</p>
      }

      @if (mayOpen("/account/become-seller")) {
        <section class="grid items-center gap-6 rounded-3xl bg-[#0C0F19] p-8 text-white md:grid-cols-[auto_1fr_auto] md:p-12">
          <span class="grid size-14 place-items-center rounded-2xl bg-accent text-accent-foreground"
            ><svg lucideStore class="size-6"></svg
          ></span>
          <div>
            <h2 class="text-2xl font-semibold md:text-3xl">Sell on Étoile</h2>
            <p class="mt-2 max-w-lg text-white/70">
              Apply with your shop. Once we have approved it, you list products, keep stock and follow your orders in one place.
            </p>
          </div>
          <a routerLink="/account/become-seller" class="btn btn-accent btn-lg justify-self-start">Apply to sell</a>
        </section>
      }
    </div>
  `,
})
export class HomePage {
  protected readonly mayOpen = mayOpen;
  protected readonly formatMoney = formatMoney;

  protected readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));
  protected readonly facets = injectQuery(() => ({ queryKey: ["facets", {}], queryFn: () => getProductFacets({}) }));
  protected readonly newest = injectQuery(() => ({
    queryKey: ["products", "newest"],
    queryFn: () => browseProducts({ size: 8, sort: "createdAt,desc" }),
  }));
  private readonly onSale = injectQuery(() => ({
    queryKey: ["products", "on-sale"],
    queryFn: () => browseProducts({ size: 4, onSale: "true", sort: "createdAt,desc" }),
  }));

  protected readonly fresh = computed<Product[]>(() => this.newest.data()?.content ?? []);
  protected readonly names = computed(() => new Map(this.categories.data()?.map((c) => [c.id, c.name])));
  protected readonly tiles = computed(() => {
    const counts = new Map(this.facets.data()?.categories.map((c) => [c.value, c.count]));
    return (this.categories.data() ?? []).slice(0, 8).map((c) => ({ ...c, count: counts.get(c.id) }));
  });
  protected readonly shelves = computed(() =>
    [
      {
        title: "On sale",
        query: { onSale: true },
        products: this.onSale.data()?.content ?? [],
        places: this.onSale.isPending() ? [1, 2, 3, 4] : [],
      },
      {
        title: "New in the shop",
        query: { sort: "createdAt,desc" },
        products: this.fresh(),
        places: this.newest.isPending() ? [1, 2, 3, 4, 5, 6, 7, 8] : [],
      },
    ].filter((shelf) => shelf.products.length || shelf.places.length),
  );
  protected readonly numbers = computed(() => {
    const facets = this.facets.data();
    if (!facets?.categories.length) return null;
    return [
      { label: "Products", value: facets.categories.reduce((sum, c) => sum + c.count, 0) },
      { label: "Brands", value: facets.brands.length },
      { label: "Free delivery from", value: formatMoney(FREE_SHIPPING) },
    ];
  });

  constructor() {
    seo({});
  }
}
