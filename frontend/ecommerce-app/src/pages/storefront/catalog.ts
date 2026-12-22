import { NgTemplateOutlet } from "@angular/common";
import { Component, computed, inject, input, linkedSignal, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { LucideSlidersHorizontal } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import {
  listCategories,
  listProducts,
  productByPrice,
  productsByCategory,
  searchProducts,
} from "@/api/products";
import { Dialog } from "@/components/dialog";
import { ProductArt } from "@/components/product-art";
import { Reveal } from "@/components/reveal";
import { seo } from "@/lib/seo";
import { formatMoney } from "@/lib/utils";

const PAGE_SIZE = 12;

@Component({
  selector: "app-catalog",
  imports: [Dialog, LucideSlidersHorizontal, NgTemplateOutlet, ProductArt, Reveal, RouterLink],
  template: `
    <ng-template #filters>
      <div class="space-y-8">
        <section>
          <h3 class="mb-3 font-display text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Search
          </h3>
          <form role="search" class="flex flex-col gap-2" (submit)="applySearch($event)">
            <input
              class="input"
              placeholder="Find…"
              aria-label="Search catalog"
              [value]="search()"
              (input)="search.set($any($event.target).value)"
            />
            <button type="submit" class="btn btn-primary btn-sm">Apply</button>
          </form>
        </section>

        <section>
          <h3 class="mb-3 font-display text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Categories
          </h3>
          <ul class="space-y-1.5 text-sm">
            <li>
              <a
                routerLink="/products"
                class="block rounded-md px-2 py-1.5 hover:bg-secondary"
                [class]="id() ? '' : 'bg-secondary font-medium'"
                (click)="filterOpen.set(false)"
                >All</a
              >
            </li>
            @for (c of categories.data(); track c.id) {
              <li>
                <a
                  [routerLink]="['/categories', c.id]"
                  class="block rounded-md px-2 py-1.5 hover:bg-secondary"
                  [class]="id() === c.id ? 'bg-secondary font-medium' : ''"
                  (click)="filterOpen.set(false)"
                  >{{ c.name }}</a
                >
              </li>
            }
          </ul>
        </section>

        <section>
          <h3 class="mb-3 font-display text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Price
          </h3>
          <div class="space-y-2">
            <div class="grid grid-cols-2 gap-2">
              <input
                class="input"
                inputmode="numeric"
                placeholder="Min"
                aria-label="Minimum price"
                [value]="low()"
                (input)="low.set($any($event.target).value)"
              />
              <input
                class="input"
                inputmode="numeric"
                placeholder="Max"
                aria-label="Maximum price"
                [value]="high()"
                (input)="high.set($any($event.target).value)"
              />
            </div>
            <button type="button" class="btn btn-outline btn-sm w-full" (click)="applyPrice()">Apply</button>
          </div>
        </section>
      </div>
    </ng-template>

    <div class="container py-8 sm:py-12">
      <header appReveal="fade" class="mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-10">
        <div>
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Catalog</p>
          <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight sm:text-4xl md:text-5xl">
            {{ keyword() ? "Results for “" + keyword() + "”" : id() ? "Category" : "All products" }}
          </h1>
          <p class="mt-2 text-sm text-muted-foreground">{{ result.data()?.totalElements ?? 0 }} items</p>
        </div>

        <div class="flex flex-wrap items-center gap-2 sm:gap-3">
          <button type="button" class="btn btn-outline btn-sm lg:hidden" (click)="filterOpen.set(true)">
            <svg lucideSlidersHorizontal></svg> Filters
          </button>
          <select
            class="select w-40 sm:w-48"
            aria-label="Sort"
            (change)="patchParams({ sort: $any($event.target).value })"
          >
            @for (o of sortOptions; track o.value) {
              <option [value]="o.value" [selected]="o.value === sortBy()">{{ o.label }}</option>
            }
          </select>
        </div>
      </header>

      <div class="grid gap-10 lg:grid-cols-[16rem_1fr]">
        <aside class="hidden lg:block" aria-label="Filters">
          <div appReveal="slide-right"><ng-container [ngTemplateOutlet]="filters" /></div>
        </aside>

        <dialog appDialog class="sheet" aria-label="Filters" [(open)]="filterOpen">
          <div class="sheet-header"><h2 class="sheet-title">Filters</h2></div>
          <div class="sheet-body"><ng-container [ngTemplateOutlet]="filters" /></div>
        </dialog>

        <section [attr.aria-busy]="result.isFetching()">
          @if (products().length > 0) {
            <div class="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
              @for (p of products(); track p.id; let i = $index) {
                <a
                  appReveal="slide-up"
                  [delay]="(i % 3) * 0.05"
                  [routerLink]="['/products', p.id]"
                  class="group block"
                >
                  <app-product-art [seed]="p.sku || p.id" ratio="portrait" [label]="number(i)" />
                  <div class="mt-3 flex items-start justify-between gap-3 sm:mt-4">
                    <div class="min-w-0">
                      <p class="text-[10px] uppercase tracking-[0.18em] text-muted-foreground sm:text-xs">
                        {{ p.sku }}
                      </p>
                      <h3 class="mt-1 truncate font-display text-sm font-semibold tracking-tight sm:text-base">
                        {{ p.name }}
                      </h3>
                    </div>
                    <span class="shrink-0 font-mono text-xs sm:text-sm">{{ formatMoney(p.price) }}</span>
                  </div>
                  <div class="mt-2 flex items-center gap-2">
                    @if (p.stockQuantity === 0) {
                      <div class="badge badge-destructive">Sold out</div>
                    } @else if (p.stockQuantity < 5) {
                      <div class="badge badge-warning">Only {{ p.stockQuantity }} left</div>
                    }
                  </div>
                </a>
              }
            </div>

            @if (totalPages() > 1) {
              <nav class="mt-12 flex items-center justify-between" aria-label="Pagination">
                <button
                  type="button"
                  class="btn btn-ghost"
                  [disabled]="pageIndex() === 0"
                  (click)="goToPage(pageIndex() - 1)"
                >
                  ← Previous
                </button>
                <span class="text-sm text-muted-foreground">Page {{ pageIndex() + 1 }} of {{ totalPages() }}</span>
                <button
                  type="button"
                  class="btn btn-ghost"
                  [disabled]="pageIndex() + 1 >= totalPages()"
                  (click)="goToPage(pageIndex() + 1)"
                >
                  Next →
                </button>
              </nav>
            }
          } @else if (result.isFetching()) {
            <div class="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
              @for (i of [1, 2, 3, 4, 5, 6]; track i) {
                <div class="space-y-4">
                  <div class="skeleton aspect-[3/4] w-full rounded-xl"></div>
                  <div class="space-y-2">
                    <div class="skeleton h-3 w-1/4"></div>
                    <div class="flex justify-between gap-4">
                      <div class="skeleton h-5 w-2/3"></div>
                      <div class="skeleton h-5 w-1/4"></div>
                    </div>
                  </div>
                </div>
              }
            </div>
          } @else {
            <div class="card p-10 text-center">
              <p class="font-display text-lg">Nothing matches that yet.</p>
              <p class="mt-2 text-sm text-muted-foreground">Try a different keyword or clear the filters.</p>
              <a routerLink="/products" class="btn btn-outline mt-4">Reset</a>
            </div>
          }
        </section>
      </div>
    </div>
  `,
})
export class CatalogPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  // From the URL: the category id and the query string.
  readonly id = input<string>();
  readonly keyword = input<string>();
  readonly minPrice = input<string>();
  readonly maxPrice = input<string>();
  readonly sort = input<string>();
  readonly page = input<string>();

  protected readonly sortBy = computed(() => this.sort() ?? "createdAt,desc");
  protected readonly pageIndex = computed(() => Number(this.page() ?? 0));

  protected readonly filterOpen = signal(false);
  protected readonly search = linkedSignal(() => this.keyword() ?? "");
  protected readonly low = linkedSignal(() => this.minPrice() ?? "");
  protected readonly high = linkedSignal(() => this.maxPrice() ?? "");

  protected readonly formatMoney = formatMoney;
  protected readonly number = (index: number) => String(index + 1).padStart(2, "0");
  protected readonly sortOptions = [
    { value: "createdAt,desc", label: "Newest" },
    { value: "price,asc", label: "Price · low to high" },
    { value: "price,desc", label: "Price · high to low" },
    { value: "name,asc", label: "Alphabetical" },
  ];

  protected readonly result = injectQuery(() => {
    const filter = {
      categoryId: this.id(),
      keyword: this.keyword(),
      minPrice: this.minPrice(),
      maxPrice: this.maxPrice(),
      sort: this.sortBy(),
      page: this.pageIndex(),
    };
    const paging = { page: filter.page, size: PAGE_SIZE };
    return {
      queryKey: ["products", filter],
      queryFn: () => {
        if (filter.keyword) return searchProducts(filter.keyword, paging);
        if (filter.categoryId) return productsByCategory(filter.categoryId, paging);
        if (filter.minPrice && filter.maxPrice)
          return productByPrice(Number(filter.minPrice), Number(filter.maxPrice), paging);
        return listProducts({ ...paging, sort: filter.sort });
      },
    };
  });
  protected readonly products = computed(() => this.result.data()?.content ?? []);
  protected readonly totalPages = computed(() => this.result.data()?.totalPages ?? 1);

  protected readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));

  constructor() {
    seo(() => {
      const keyword = this.keyword();
      return keyword
        ? { title: `Search · ${keyword}`, description: `Search results for "${keyword}".` }
        : { title: "Catalog", description: "Browse the full catalog — newly listed first." };
    });
  }

  /** Changes the query string. An empty value removes it, and any change goes back to page one. */
  protected patchParams(patch: Record<string, string | number | null>) {
    const queryParams = Object.fromEntries(
      Object.entries({ page: null, ...patch }).map(([key, value]) => [key, value || null]),
    );
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: "merge",
      replaceUrl: true,
    });
  }

  protected goToPage(page: number) {
    this.patchParams({ page });
  }

  protected applySearch(event: Event) {
    event.preventDefault();
    this.patchParams({ keyword: this.search().trim() });
    this.filterOpen.set(false);
  }

  protected applyPrice() {
    this.patchParams({ minPrice: this.low(), maxPrice: this.high() });
    this.filterOpen.set(false);
  }
}
