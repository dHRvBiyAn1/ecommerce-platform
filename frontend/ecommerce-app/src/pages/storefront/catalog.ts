import { Location, NgTemplateOutlet } from "@angular/common";
import { Component, computed, inject, input, linkedSignal, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import {
  LucideArrowLeft,
  LucideArrowRight,
  LucideChevronDown,
  LucideChevronRight,
  LucideLayoutGrid,
  LucideList,
  LucideSearch,
  LucideSlidersHorizontal,
  LucideX,
} from "@lucide/angular";
import { injectQuery, keepPreviousData } from "@tanstack/angular-query";
import { browseProducts, getProductFacets, listCategories } from "@/api/products";
import { CompareBar } from "@/components/compare-bar";
import { Dialog } from "@/components/dialog";
import { Pages } from "@/components/pages";
import { ProductCard, ProductCardSkeleton } from "@/components/product-card";
import { Stars } from "@/components/stars";
import { mayOpen } from "@/lib/menus";
import { persisted } from "@/lib/persisted";
import { seo } from "@/lib/seo";
import { SWATCHES, formatMoney } from "@/lib/utils";

/** With the tile about selling, each of these fills whole rows of three. */
const PAGE_SIZES = [8, 20, 32];
const BRANDS_SHOWN = 4;

type Params = Record<string, string | number | boolean | string[] | null>;
type ListName = "category" | "brand" | "feature" | "colour" | "material";

/** A name that is in the address once arrives as text, more than once as a list. */
const asList = (value?: string | string[]) => (value ? [value].flat() : []);

const view = persisted("ecom-catalog", { list: false });

/** One part of the filters that folds up. */
@Component({
  selector: "app-filter-group",
  imports: [LucideChevronDown],
  host: { class: "block border-t py-5" },
  template: `
    <details class="group" [open]="open()">
      <summary
        class="flex cursor-pointer list-none items-center justify-between text-sm font-medium [&::-webkit-details-marker]:hidden"
      >
        {{ title() }}
        <svg lucideChevronDown class="size-4 text-muted-foreground transition-transform group-open:rotate-180"></svg>
      </summary>
      <div class="pt-3"><ng-content /></div>
    </details>
  `,
})
class FilterGroup {
  readonly title = input.required<string>();
  readonly open = input(true);
}

@Component({
  selector: "app-catalog",
  imports: [
    CompareBar,
    Dialog,
    FilterGroup,
    LucideArrowLeft,
    LucideArrowRight,
    LucideChevronDown,
    LucideChevronRight,
    LucideLayoutGrid,
    LucideList,
    LucideSearch,
    LucideSlidersHorizontal,
    LucideX,
    NgTemplateOutlet,
    Pages,
    ProductCard,
    ProductCardSkeleton,
    RouterLink,
    Stars,
  ],
  template: `
    <ng-template #filters>
      @let f = facets.data();
      <app-filter-group title="Category">
        <ng-container
          [ngTemplateOutlet]="choices"
          [ngTemplateOutletContext]="{ name: 'category', options: f?.categories }"
        />
      </app-filter-group>

      <app-filter-group title="Price">
        <div class="relative mx-0.5 h-4">
          <div class="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded bg-border"></div>
          <div
            class="absolute top-1/2 h-0.5 -translate-y-1/2 rounded bg-primary"
            [style.left.%]="percent(from())"
            [style.right.%]="100 - percent(to())"
          ></div>
          <input
            type="range"
            class="range"
            aria-label="Lowest price"
            [min]="bounds().min"
            [max]="bounds().max"
            step="10"
            [value]="from()"
            (input)="low.set(Math.min($any($event.target).valueAsNumber, to()))"
            (change)="applyPrice()"
          />
          <input
            type="range"
            class="range"
            aria-label="Highest price"
            [min]="bounds().min"
            [max]="bounds().max"
            step="10"
            [value]="to()"
            (input)="high.set(Math.max($any($event.target).valueAsNumber, from()))"
            (change)="applyPrice()"
          />
        </div>
        <div class="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm text-muted-foreground">
          @for (box of priceBoxes; track box.label) {
            @if ($index === 1) {
              <span>–</span>
            }
            <label class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2">₹</span>
              <input
                type="number"
                min="0"
                class="input h-9 pl-7 tabular-nums text-foreground [appearance:textfield] [&::-webkit-inner-spin-button]:hidden"
                [attr.aria-label]="box.label"
                [value]="box.shown()"
                (change)="box.value.set($any($event.target).value); applyPrice()"
              />
            </label>
          }
        </div>
      </app-filter-group>

      @if (f?.brands?.length || brand().length) {
        <app-filter-group title="Brand">
          <label class="relative mb-3 block">
            <svg
              lucideSearch
              class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            ></svg>
            <input
              class="input h-9 pl-9"
              placeholder="Search brands"
              aria-label="Search brands"
              [value]="brandSearch()"
              (input)="brandSearch.set($any($event.target).value)"
            />
          </label>
          <ng-container
            [ngTemplateOutlet]="choices"
            [ngTemplateOutletContext]="{ name: 'brand', options: brandsShown() }"
          />
          @if (brandsFound().length > brandsShown().length) {
            <button type="button" class="mt-3 text-xs font-medium underline underline-offset-2" (click)="allBrands.set(true)">
              Show {{ brandsFound().length - brandsShown().length }} more
            </button>
          }
        </app-filter-group>
      }

      @if (f?.features?.length || feature().length) {
        <app-filter-group title="Features">
          <div class="flex flex-wrap gap-1.5">
            @for (o of f?.features; track o.value) {
              <button
                type="button"
                class="chip"
                [attr.aria-pressed]="feature().includes(o.value)"
                (click)="toggle('feature', o.value)"
              >
                {{ o.value }}
              </button>
            }
          </div>
        </app-filter-group>
      }

      @if (f?.colours?.length || colour().length) {
        <app-filter-group title="Colour">
          <div class="flex flex-wrap gap-2.5">
            @for (o of f?.colours; track o.value) {
              <button
                type="button"
                class="size-6 rounded-full border border-foreground/15 ring-offset-2 ring-offset-background transition-shadow aria-pressed:ring-2 aria-pressed:ring-foreground"
                [style.background]="swatches[o.value] ?? 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)'"
                [title]="o.value"
                [attr.aria-label]="o.value + ', ' + o.count"
                [attr.aria-pressed]="colour().includes(o.value)"
                (click)="toggle('colour', o.value)"
              ></button>
            }
          </div>
        </app-filter-group>
      }

      <app-filter-group title="Rating">
        <div class="space-y-2.5 text-sm">
          @for (r of ratings; track r.value) {
            <label class="flex cursor-pointer items-center gap-2.5">
              <input
                type="radio"
                class="radio"
                name="rating"
                [checked]="minRating() === r.value"
                (click)="patchParams({ minRating: minRating() === r.value ? null : r.value })"
              />
              <app-stars [rating]="+r.value" />
              <span class="text-xs text-muted-foreground">{{ r.label }}</span>
            </label>
          }
        </div>
      </app-filter-group>

      <app-filter-group title="Availability">
        <div class="space-y-2.5 text-sm">
          @for (s of switches; track s.name) {
            <label class="flex cursor-pointer items-center justify-between">
              {{ s.label }}
              <input
                type="checkbox"
                role="switch"
                class="switch"
                [checked]="s.on()"
                (change)="s.set($any($event.target).checked)"
              />
            </label>
          }
        </div>
      </app-filter-group>

      @if (f?.materials?.length || material().length) {
        <app-filter-group title="Material" [open]="material().length > 0">
          <ng-container
            [ngTemplateOutlet]="choices"
            [ngTemplateOutletContext]="{ name: 'material', options: f?.materials }"
          />
        </app-filter-group>
      }
    </ng-template>

    <ng-template #filtersLoading>
      @for (height of ["h-60", "h-16", "h-40", "h-20", "h-20"]; track $index) {
        <div class="border-t py-5" aria-hidden="true">
          <div class="skeleton h-5 w-24"></div>
          <div class="skeleton mt-3" [class]="height"></div>
        </div>
      }
    </ng-template>

    <ng-template #choices let-name="name" let-options="options">
      <div class="space-y-2.5 text-sm">
        @for (o of options; track o.value) {
          <label class="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              class="check"
              [checked]="chosen($any(name)).includes(o.value)"
              (change)="toggle($any(name), o.value)"
            />
            <span class="flex-1 truncate">{{ name === "category" ? categoryNames().get(o.value) : o.value }}</span>
            <span class="text-xs tabular-nums text-muted-foreground">{{ o.count }}</span>
          </label>
        } @empty {
          <p class="text-xs text-muted-foreground">Nothing to choose from.</p>
        }
      </div>
    </ng-template>

    <ng-template #viewSwitch>
      <div class="flex rounded-full bg-secondary p-1" role="group" aria-label="View">
        @for (v of [false, true]; track v) {
          <button
            type="button"
            class="grid size-7 place-items-center rounded-full text-muted-foreground transition-colors aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
            [attr.aria-label]="v ? 'List' : 'Grid'"
            [attr.aria-pressed]="listView() === v"
            (click)="setView(v)"
          >
            @if (v) {
              <svg lucideList class="size-4"></svg>
            } @else {
              <svg lucideLayoutGrid class="size-4"></svg>
            }
          </button>
        }
      </div>
    </ng-template>

    <ng-template #sorting>
      <label class="relative inline-flex shrink-0 items-center">
        <span class="sr-only">Sort by</span>
        <select
          class="chip h-8 appearance-none pr-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:h-9"
          (change)="patchParams({ sort: $any($event.target).value })"
        >
          @for (o of sortOptions(); track o.value) {
            <option [value]="o.value" [selected]="o.value === sortBy()">{{ o.label }}</option>
          }
        </select>
        <svg lucideChevronDown class="pointer-events-none absolute right-3 size-3.5"></svg>
      </label>
    </ng-template>

    <ng-template #chips>
      @for (c of active(); track c.label) {
        <button
          type="button"
          class="chip shrink-0 bg-secondary duration-200 animate-in fade-in zoom-in-95"
          [attr.aria-label]="'Remove filter ' + c.label"
          (click)="patchParams(c.remove)"
        >
          {{ c.label }} <svg lucideX></svg>
        </button>
      }
    </ng-template>

    <div class="container pb-4 pt-5">
      <nav class="mb-4 hidden items-center gap-2 text-xs text-muted-foreground lg:flex" aria-label="Breadcrumb">
        <a routerLink="/" class="hover:text-foreground">Home</a>
        <svg lucideChevronRight class="size-3"></svg>
        @if (title() !== "All products") {
          <a routerLink="/products" class="hover:text-foreground">Shop</a>
          <svg lucideChevronRight class="size-3"></svg>
        }
        <span class="font-medium text-foreground" aria-current="page">{{ title() }}</span>
      </nav>

      <header class="flex items-end justify-between gap-4">
        <div class="flex min-w-0 items-center gap-3 lg:block">
          <button type="button" class="btn btn-ghost btn-icon shrink-0 bg-secondary lg:hidden" aria-label="Back" (click)="back()">
            <svg lucideArrowLeft></svg>
          </button>
          <div class="min-w-0">
            <h1 class="text-2xl font-semibold tracking-tight lg:text-4xl">
              {{ title() }}
              <span class="ml-1 text-sm font-normal tracking-normal text-muted-foreground" role="status">
                @if (result.data(); as r) {
                  {{ r.totalElements }} {{ r.totalElements === 1 ? "product" : "products" }}
                }
              </span>
            </h1>
            @if (searchedFor()) {
              <p class="mt-1 text-sm text-muted-foreground">We found nothing for “{{ keyword() }}”.</p>
            }
            @if (current(); as c) {
              <p class="mt-1 hidden text-sm text-muted-foreground lg:block">{{ c.description }}</p>
            } @else if (category().length === 1 && categories.isPending()) {
              <div class="skeleton mt-1 hidden h-5 w-80 lg:block" aria-hidden="true"></div>
            }
          </div>
        </div>
        <div class="hidden items-center gap-2 lg:flex">
          <span class="text-xs text-muted-foreground">Sort by:</span>
          <ng-container [ngTemplateOutlet]="sorting" />
          <ng-container [ngTemplateOutlet]="viewSwitch" />
        </div>
      </header>

      <div class="mt-4 lg:hidden">
        <form role="search" class="relative" (submit)="applySearch($event)">
          <svg
            lucideSearch
            class="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          ></svg>
          <input
            type="search"
            name="keyword"
            class="input rounded-full border-transparent bg-secondary pl-10"
            [placeholder]="'Search in ' + (current()?.name?.toLowerCase() ?? 'all products')"
            aria-label="Search in this list"
            [value]="keyword() ?? ''"
          />
        </form>
        <div class="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          <button type="button" class="chip shrink-0 border-primary bg-primary text-primary-foreground" (click)="filterOpen.set(true)">
            <svg lucideSlidersHorizontal></svg> Filters
            @if (active().length) {
              <span class="grid size-4 place-items-center rounded-full bg-accent text-[10px] text-accent-foreground">{{
                active().length
              }}</span>
            }
          </button>
          <ng-container [ngTemplateOutlet]="sorting" />
          <ng-container [ngTemplateOutlet]="chips" />
        </div>
        <div class="mt-2 flex items-center justify-between text-xs text-muted-foreground">
          <span>{{ showing() }}</span>
          <ng-container [ngTemplateOutlet]="viewSwitch" />
        </div>
      </div>

      <div class="mt-5 grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)] xl:gap-10">
        <aside class="hidden lg:block" aria-label="Filters">
          <div class="flex h-8 items-center justify-between pb-4">
            <span class="flex items-center gap-2 text-sm font-medium">
              <svg lucideSlidersHorizontal class="size-4"></svg> Filters
            </span>
            @if (active().length) {
              <a routerLink="/products" class="text-xs text-muted-foreground underline underline-offset-2">Clear all</a>
            }
          </div>
          <ng-container [ngTemplateOutlet]="facets.isPending() ? filtersLoading : filters" />
        </aside>

        <dialog appDialog class="sheet" aria-label="Filters" [(open)]="filterOpen">
          <div class="sheet-header"><h2 class="sheet-title">Filters</h2></div>
          @if (filterOpen()) {
            <div class="sheet-body">
              <ng-container [ngTemplateOutlet]="facets.isPending() ? filtersLoading : filters" />
              <div class="sticky -bottom-6 -mx-6 -mb-6 flex gap-2 border-t bg-background p-4">
                <a routerLink="/products" class="btn btn-outline flex-1" (click)="filterOpen.set(false)">Clear all</a>
                <button type="button" class="btn btn-primary flex-1" (click)="filterOpen.set(false)">
                  Show {{ result.data()?.totalElements ?? "" }}
                </button>
              </div>
            </div>
          }
        </dialog>

        <section class="min-w-0" [attr.aria-busy]="result.isFetching()">
          <div class="mb-4 hidden min-h-8 flex-wrap items-center gap-2 lg:flex">
            <ng-container [ngTemplateOutlet]="chips" />
            @if (active().length > 1) {
              <a routerLink="/products" class="text-xs text-muted-foreground underline underline-offset-2">Clear all</a>
            }
            <span class="ml-auto text-xs text-muted-foreground">{{ showing() }}</span>
          </div>

          @if (products().length > 0) {
            <div
              class="stagger grid gap-x-3 gap-y-7 transition-opacity sm:gap-x-4"
              [class]="listView() ? 'grid-cols-1' : 'grid-cols-2 lg:grid-cols-3'"
              [class.opacity-60]="result.isPlaceholderData()"
            >
              @for (p of products(); track p.id) {
                @if ($index === 4 && mayOpen("/account/become-seller")) {
                  <a
                    routerLink="/account/become-seller"
                    class="group/tile flex items-center gap-4 rounded-2xl bg-[#0C0F19] p-5 text-white"
                    [class]="listView() ? '' : 'col-span-2 lg:col-span-1 lg:flex-col lg:items-start lg:justify-between'"
                  >
                    <span class="badge badge-accent">Sell with us</span>
                    <span class="flex-1 lg:flex-none">
                      <span class="block text-sm font-medium tracking-tight lg:text-xl">Open your own shop on Étoile.</span>
                      <span class="mt-1 block text-xs text-white/60 lg:text-sm">Apply once, list your products after approval.</span>
                    </span>
                    <span class="btn btn-sm hidden bg-white text-[#0C0F19]" [class]="listView() ? 'sm:flex' : 'lg:flex'">
                      Start selling
                      <svg lucideArrowRight class="transition-transform group-hover/tile:translate-x-0.5"></svg>
                    </span>
                  </a>
                }
                <app-product-card [product]="p" [category]="categoryNames().get(p.categoryId)" [list]="listView()" />
              }
            </div>

            <div class="mt-10 hidden items-center justify-between text-xs text-muted-foreground lg:flex">
              <span class="w-32">Page {{ pageIndex() + 1 }} of {{ totalPages() }}</span>
              <app-pages [page]="pageIndex()" [total]="totalPages()" (go)="goToPage($event)" />
              <label class="flex w-32 items-center justify-end gap-2">
                Per page
                <select class="chip h-8 px-2.5" (change)="patchParams({ size: $any($event.target).value })">
                  @for (n of pageSizes; track n) {
                    <option [value]="n" [selected]="n === pageSize()">{{ n }}</option>
                  }
                </select>
              </label>
            </div>
            @if (result.data(); as r) {
              <div class="mt-8 space-y-3 text-center text-xs text-muted-foreground lg:hidden">
                <p>Showing {{ products().length }} of {{ r.totalElements }}</p>
                <div class="h-0.5 overflow-hidden rounded bg-border">
                  <div
                    class="h-full bg-primary transition-[width] duration-300"
                    [style.width.%]="(100 * products().length) / r.totalElements"
                  ></div>
                </div>
                @if (products().length < r.totalElements) {
                  <button
                    type="button"
                    class="btn btn-outline w-full"
                    [disabled]="result.isFetching()"
                    (click)="patchParams({ size: pageSize() + 8 })"
                  >
                    Load more <svg lucideChevronDown></svg>
                  </button>
                }
              </div>
            }
          } @else if (result.isPending()) {
            <div
              class="grid gap-x-3 gap-y-7 sm:gap-x-4"
              [class]="listView() ? 'grid-cols-1' : 'grid-cols-2 lg:grid-cols-3'"
            >
              @for (i of [1, 2, 3, 4, 5, 6, 7, 8, 9]; track i) {
                <app-product-card-skeleton [list]="listView()" />
              }
            </div>
          } @else {
            <div class="card p-10 text-center">
              @if (result.isError()) {
                <p class="font-medium">The products did not load.</p>
                <button type="button" class="btn btn-outline mt-4" (click)="result.refetch()">Try again</button>
              } @else {
                <p class="font-medium">Nothing matches that yet.</p>
                <p class="mt-1 text-sm text-muted-foreground">Try a different word or clear the filters.</p>
                <a routerLink="/products" class="btn btn-outline mt-4">Clear all</a>
              }
            </div>
          }
        </section>
      </div>

      @if (current(); as c) {
        <section class="reveal mt-14 rounded-2xl bg-secondary p-6 lg:p-8">
          <h2 class="font-semibold tracking-tight">How to choose {{ c.name.toLowerCase() }}</h2>
          <p class="mt-2 max-w-4xl text-sm leading-relaxed text-muted-foreground">
            Start with the material and the features you need, then set a price range. Pick up to four products with the
            compare button to see them side by side. Orders over ₹499 ship free.
          </p>
        </section>
      }
    </div>

    <app-compare-bar />
  `,
})
export class CatalogPage {
  protected readonly mayOpen = mayOpen;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);

  // From the query string.
  readonly keyword = input<string>();
  readonly category = input([], { transform: asList });
  readonly brand = input([], { transform: asList });
  readonly feature = input([], { transform: asList });
  readonly colour = input([], { transform: asList });
  readonly material = input([], { transform: asList });
  readonly minPrice = input<string>();
  readonly maxPrice = input<string>();
  readonly minRating = input<string>();
  readonly inStock = input<string>();
  readonly shipsFast = input<string>();
  readonly onSale = input<string>();
  readonly sort = input<string>();
  readonly page = input<string>();
  readonly size = input<string>();

  protected readonly pageIndex = computed(() => Number(this.page() ?? 0));
  protected readonly pageSize = computed(() => Number(this.size() ?? PAGE_SIZES[0]));

  protected readonly Math = Math;
  protected readonly swatches = SWATCHES;
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly filterOpen = signal(false);
  protected readonly brandSearch = signal("");
  protected readonly allBrands = signal(false);
  protected readonly listView = computed(() => view.state().list);
  protected readonly setView = (list: boolean) => view.patch({ list });
  protected readonly sortOptions = computed(() => [
    ...(this.keyword() ? [{ value: "relevance", label: "Best match" }] : []),
    { value: "createdAt,desc", label: "Newest" },
    { value: "ratingAverage,desc", label: "Best rated" },
    { value: "price,asc", label: "Price: low to high" },
    { value: "price,desc", label: "Price: high to low" },
    { value: "name,asc", label: "Name: A to Z" },
  ]);
  protected readonly sortBy = computed(
    () => this.sortOptions().find((o) => o.value === this.sort())?.value ?? this.sortOptions()[0].value,
  );
  protected readonly ratings = [
    { value: "5", label: "5 only" },
    { value: "4", label: "4 & up" },
    { value: "3", label: "3 & up" },
  ];
  protected readonly switches = [
    { name: "inStock", label: "In stock only", value: this.inStock },
    { name: "shipsFast", label: "Ships in 2 days", value: this.shipsFast },
    { name: "onSale", label: "On sale", value: this.onSale },
  ].map(({ name, label, value }) => ({
    name,
    label,
    on: () => value() === "true",
    set: (on: boolean) => this.patchParams({ [name]: on }),
  }));

  private readonly filter = computed(() => ({
    keyword: this.keyword(),
    category: this.category(),
    brand: this.brand(),
    feature: this.feature(),
    colour: this.colour(),
    material: this.material(),
    minPrice: this.minPrice(),
    maxPrice: this.maxPrice(),
    minRating: this.minRating(),
    inStock: this.inStock(),
    onSale: this.onSale(),
    shipsFast: this.shipsFast(),
  }));
  protected readonly result = injectQuery(() => {
    const params = { ...this.filter(), sort: this.sortBy(), page: this.pageIndex(), size: this.pageSize() };
    return {
      queryKey: ["products", params],
      queryFn: () => browseProducts(params),
      placeholderData: keepPreviousData,
    };
  });
  protected readonly products = computed(() => this.result.data()?.content ?? []);
  protected readonly totalPages = computed(() => Math.max(1, this.result.data()?.totalPages ?? 1));
  protected readonly showing = computed(() => {
    const total = this.result.data()?.totalElements;
    if (!total) return "";
    const first = this.pageIndex() * this.pageSize();
    return `Showing ${first + 1}–${first + this.products().length} of ${total}`;
  });

  protected readonly facets = injectQuery(() => {
    const params = this.filter();
    return { queryKey: ["product-facets", params], queryFn: () => getProductFacets(params), placeholderData: keepPreviousData };
  });
  /** The word the shop used instead of a mistyped one. */
  protected readonly searchedFor = computed(() => {
    // Not the word of the search before, while the new one loads.
    if (!this.keyword() || this.facets.isPlaceholderData()) return undefined;
    return this.facets.data()?.searchedFor || undefined;
  });
  protected readonly brandsFound = computed(() =>
    (this.facets.data()?.brands ?? []).filter((b) => b.value.toLowerCase().includes(this.brandSearch().toLowerCase())),
  );
  protected readonly brandsShown = computed(() =>
    this.allBrands() ? this.brandsFound() : this.brandsFound().slice(0, BRANDS_SHOWN),
  );

  /** The ends of the price slider, on whole tens like its steps. */
  protected readonly bounds = computed(() => ({
    min: Math.floor((this.facets.data()?.lowestPrice ?? 0) / 10) * 10,
    max: Math.ceil((this.facets.data()?.highestPrice ?? 0) / 10) * 10,
  }));
  protected readonly low = linkedSignal<string | number>(() => this.minPrice() ?? "");
  protected readonly high = linkedSignal<string | number>(() => this.maxPrice() ?? "");
  protected readonly from = computed(() => Number(this.low() || this.bounds().min));
  protected readonly to = computed(() => Number(this.high() || this.bounds().max));
  protected readonly priceBoxes = [
    { label: "Minimum price", value: this.low, shown: this.from },
    { label: "Maximum price", value: this.high, shown: this.to },
  ];

  protected readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));
  protected readonly categoryNames = computed(() => new Map(this.categories.data()?.map((c) => [c.id, c.name])));
  /** The category, when the page shows exactly one. */
  protected readonly current = computed(() => {
    const [id, ...more] = this.category();
    return more.length ? undefined : this.categories.data()?.find((c) => c.id === id);
  });
  protected readonly title = computed(() => {
    if (this.keyword()) return `Results for “${this.searchedFor() ?? this.keyword()}”`;
    return this.current()?.name ?? (this.onSale() ? "Deals" : "All products");
  });

  /** Every filter that is on, and the change that takes it off. */
  protected readonly active = computed<{ label: string; remove: Params }[]>(() => {
    const lists: ListName[] = ["category", "brand", "feature", "colour", "material"];
    const low = this.minPrice();
    const high = this.maxPrice();
    const price = low && high ? `${money(low)} – ${money(high)}` : low ? `From ${money(low)}` : `Up to ${money(high)}`;
    return [
      ...(this.keyword() ? [{ label: `“${this.keyword()}”`, remove: { keyword: null } }] : []),
      ...lists.flatMap((name) =>
        this.chosen(name).map((value) => ({
          label: name === "category" ? (this.categoryNames().get(value) ?? "Category") : value,
          remove: { [name]: this.without(name, value) },
        })),
      ),
      ...(low || high ? [{ label: price, remove: { minPrice: null, maxPrice: null } }] : []),
      ...this.ratings
        .filter((r) => r.value === this.minRating())
        .map((r) => ({ label: `Rated ${r.label}`, remove: { minRating: null } })),
      ...this.switches.filter((s) => s.on()).map((s) => ({ label: s.label, remove: { [s.name]: null } })),
    ];
  });

  constructor() {
    seo(() => {
      const title = this.title();
      return { title, description: this.current()?.description ?? `${title} at Étoile.` };
    });
  }

  protected chosen(name: ListName): string[] {
    return this[name]();
  }

  private without(name: ListName, value: string) {
    return this.chosen(name).filter((v) => v !== value);
  }

  protected toggle(name: ListName, value: string) {
    const rest = this.without(name, value);
    this.patchParams({ [name]: rest.length < this.chosen(name).length ? rest : [...rest, value] });
  }

  /** Changes the query string. An empty value removes it, and any change goes back to page one. */
  protected patchParams(patch: Params, keepScroll = true) {
    const queryParams = Object.fromEntries(
      Object.entries({ page: null, ...patch }).map(([key, value]) => [key, value && String(value) ? value : null]),
    );
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: "merge",
      replaceUrl: true,
      scroll: keepScroll ? "manual" : "after-transition",
    });
  }

  protected goToPage(page: number) {
    this.patchParams({ page }, false);
  }

  protected applySearch(event: SubmitEvent) {
    event.preventDefault();
    const keyword = new FormData(event.target as HTMLFormElement).get("keyword") as string;
    this.patchParams({ keyword: keyword.trim() });
  }

  protected applyPrice() {
    const { min, max } = this.bounds();
    this.patchParams({
      minPrice: this.from() > min ? this.from() : null,
      maxPrice: this.to() < max ? this.to() : null,
    });
  }

  protected percent(price: number) {
    const { min, max } = this.bounds();
    return max > min ? Math.min(100, Math.max(0, (100 * (price - min)) / (max - min))) : 0;
  }

  protected back() {
    this.location.back();
  }
}

const money = (value?: string) => formatMoney(Number(value));
