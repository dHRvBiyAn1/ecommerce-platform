import { Component, computed, inject, input, linkedSignal, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import {
  LucideCheck,
  LucideChevronLeft,
  LucideChevronRight,
  LucideHeart,
  LucideMinus,
  LucidePackageCheck,
  LucidePlus,
  LucideShare,
  LucideShoppingCart,
  LucideTruck,
  LucideZoomIn,
} from "@lucide/angular";
import { QueryClient, injectQuery, keepPreviousData } from "@tanstack/angular-query";
import { browseProducts, getProduct, listCategories } from "@/api/products";
import { getProductExtras } from "@/api/reviews";
import type { Product, SpringPage } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { ProductArt } from "@/components/product-art";
import { ProductCard } from "@/components/product-card";
import { ProductReviewsSection } from "@/components/product-reviews";
import { Stars } from "@/components/stars";
import { toast } from "@/components/toaster";
import { mayOpen } from "@/lib/menus";
import { seo } from "@/lib/seo";
import { injectShopping } from "@/lib/shopping";
import { SWATCHES, compact, earlierPrice, formatMoney } from "@/lib/utils";
import { FREE_SHIPPING, SHIPPING_COST } from "@/stores/cart";
import { saved } from "@/stores/saved";

const RELATED = 4;
const LOW_STOCK = 5;

const colourOf = (p: Product) => p.attributes?.colours?.[0];
const editionOf = (p: Product) => p.attributes?.edition;

/** One entry per name, the first product that has it. */
function choices(products: Product[], nameOf: (p: Product) => string | undefined) {
  const found = new Map<string, Product>();
  for (const p of products) {
    const name = nameOf(p);
    if (name && !found.has(name)) found.set(name, p);
  }
  return found.size > 1 ? [...found].map(([name, product]) => ({ name, product })) : [];
}

@Component({
  selector: "app-product-detail",
  imports: [
    Dialog,
    LucideCheck,
    LucideChevronLeft,
    LucideChevronRight,
    LucideHeart,
    LucideMinus,
    LucidePackageCheck,
    LucidePlus,
    LucideShare,
    LucideShoppingCart,
    LucideTruck,
    LucideZoomIn,
    ProductArt,
    ProductCard,
    ProductReviewsSection,
    RouterLink,
    Stars,
  ],
  template: `
    @if (product.data(); as p) {
      <div class="container pb-32 pt-5 md:pb-12">
        <nav aria-label="Breadcrumb" class="flex items-center gap-1.5 overflow-hidden text-xs text-muted-foreground">
          <a routerLink="/" class="hover:text-foreground">Home</a>
          <svg lucideChevronRight class="size-3 shrink-0"></svg>
          <a routerLink="/products" [queryParams]="{ category: p.categoryId }" class="whitespace-nowrap hover:text-foreground">{{
            category() ?? "Shop"
          }}</a>
          <svg lucideChevronRight class="size-3 shrink-0"></svg>
          <span class="truncate font-medium text-foreground" aria-current="page">{{ p.name }}</span>
        </nav>

        <div class="mt-4 grid items-start gap-6 lg:grid-cols-[1.2fr_1fr] lg:gap-10">
          <section aria-label="Pictures" class="flex min-w-0 flex-col-reverse gap-3 md:flex-row lg:sticky lg:top-20">
            <div class="flex gap-2.5 md:w-[4.5rem] md:shrink-0 md:flex-col">
              @for (picture of pictures(); track $index) {
                <button
                  type="button"
                  class="w-16 rounded-xl p-0.5 ring-1 ring-transparent transition-shadow aria-pressed:ring-2 aria-pressed:ring-primary md:w-full"
                  [attr.aria-label]="'Picture ' + ($index + 1)"
                  [attr.aria-pressed]="shown() === $index"
                  (click)="show($index)"
                >
                  <app-product-art [seed]="picture.seed" [category]="p.categoryId" [imageUrl]="picture.url" />
                </button>
              }
            </div>
            <div class="group relative min-w-0 flex-1" [attr.data-photo]="p.id">
              @for (picture of [pictures()[shown()]]; track picture.url ?? picture.seed) {
                <app-product-art
                  class="fade-in-0 duration-300 !rounded-2xl"
                  [class.animate-in]="turned()"
                  role="img"
                  [attr.aria-label]="p.name"
                  [seed]="picture.seed"
                  [category]="p.categoryId"
                  [imageUrl]="picture.url"
                />
              }
              @if (badge(); as text) {
                <span class="badge badge-accent absolute left-3 top-3">{{ text }}</span>
              }
              <button
                type="button"
                class="absolute right-3 top-3 grid size-10 place-items-center rounded-full bg-white text-[#0C0F19] shadow-sm transition-transform hover:scale-105 active:scale-95"
                aria-label="Look closer"
                (click)="zoomed.set(true)"
              >
                <svg lucideZoomIn class="size-4"></svg>
              </button>
              @if (pictures().length > 1) {
                <div class="absolute inset-x-0 bottom-3 flex justify-center gap-1.5" aria-hidden="true">
                  @for (picture of pictures(); track $index) {
                    <span
                      class="h-1 rounded-full bg-[#0C0F19] transition-all"
                      [class]="shown() === $index ? 'w-5' : 'w-1 opacity-25'"
                    ></span>
                  }
                </div>
              }
            </div>
          </section>

          <section aria-label="Product" class="stagger min-w-0">
            <div class="flex items-center gap-2">
              @if (p.attributes?.brand; as brand) {
                <a
                  routerLink="/products"
                  [queryParams]="{ brand }"
                  class="text-xs uppercase tracking-wide text-muted-foreground hover:text-foreground"
                  >{{ brand }}</a
                >
              }
              @if (p.stockQuantity <= 0) {
                <span class="badge badge-destructive">Sold out</span>
              } @else if (p.stockQuantity < lowStock) {
                <span class="badge badge-warning">Only {{ p.stockQuantity }} left</span>
              } @else {
                <span class="badge badge-success">In stock</span>
              }
              <button type="button" class="btn btn-ghost btn-icon ml-auto" aria-label="Share" (click)="share(p)">
                <svg lucideShare></svg>
              </button>
            </div>

            <h1 class="mt-2 text-3xl font-semibold md:text-4xl">{{ p.name }}</h1>
            <p class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <app-stars [rating]="p.ratingAverage ?? 0" />
              @if (p.ratingCount) {
                <span class="font-semibold tabular-nums">{{ p.ratingAverage?.toFixed(1) }}</span>
              }
              <button type="button" class="text-muted-foreground underline underline-offset-4" (click)="toReviews()">
                {{ p.ratingCount ? p.ratingCount + (p.ratingCount === 1 ? " review" : " reviews") : "No reviews yet" }}
              </button>
              @if (extras.data()?.soldLast30Days; as sold) {
                <span class="text-muted-foreground">· {{ compact(sold) }} sold in the last 30 days</span>
              }
            </p>
            <p class="mt-4 max-w-prose text-pretty text-muted-foreground">{{ p.description }}</p>

            <p class="mt-5 flex flex-wrap items-center gap-3">
              <span class="text-3xl font-semibold tabular-nums tracking-tight">{{ formatMoney(p.price) }}</span>
              @if (before(); as price) {
                <s class="text-xl tabular-nums text-muted-foreground"
                  ><span class="sr-only">Before </span>{{ formatMoney(price) }}</s
                >
                <span class="badge badge-accent">Save {{ formatMoney(price - p.price) }}</span>
              }
            </p>

            <div class="mt-6 space-y-5 border-t pt-6 empty:hidden">
              @if (extras.isPending() && p.attributes?.family) {
                @if (colourOf(p)) {
                  <div class="skeleton h-[4.25rem] w-48" aria-hidden="true"></div>
                }
                @if (editionOf(p)) {
                  <div class="skeleton h-[5.875rem]" aria-hidden="true"></div>
                }
              }
              @if (colours().length) {
                <div role="group" aria-label="Colour">
                  <p class="flex justify-between text-sm">
                    <span>Colour: <b class="font-semibold">{{ colourOf(p) }}</b></span>
                    <span class="text-xs text-muted-foreground">{{ colours().length }} options</span>
                  </p>
                  <div class="mt-3 flex flex-wrap gap-3">
                    @for (c of colours(); track c.name) {
                      <a
                        [routerLink]="['/products', c.product.id]"
                        replaceUrl
                        scroll="manual"
                        class="grid size-9 place-items-center rounded-full border border-foreground/15 ring-offset-2 ring-offset-background transition-shadow hover:ring-2 hover:ring-foreground/30 aria-[current]:ring-2 aria-[current]:ring-primary"
                        [style.background-color]="SWATCHES[c.name]"
                        [attr.aria-label]="c.name"
                        [attr.aria-current]="c.name === colourOf(p) || null"
                      ></a>
                    }
                  </div>
                </div>
              }
              @if (editions().length) {
                <div role="group" aria-label="Edition">
                  <p class="text-sm">Edition: <b class="font-semibold">{{ editionOf(p) }}</b></p>
                  <div class="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    @for (e of editions(); track e.name) {
                      <a
                        [routerLink]="['/products', e.product.id]"
                        replaceUrl
                        scroll="manual"
                        class="group relative rounded-xl border p-3 text-sm transition-colors hover:border-foreground/40 aria-[current]:border-primary aria-[current]:bg-secondary aria-[current]:ring-1 aria-[current]:ring-primary"
                        [attr.aria-current]="e.name === editionOf(p) || null"
                      >
                        <span class="block font-medium">{{ e.name }}</span>
                        <span class="text-xs tabular-nums text-muted-foreground">{{ formatMoney(e.product.price) }}</span>
                        <svg lucideCheck class="absolute right-3 top-3 hidden size-4 animate-pop group-aria-[current]:block"></svg>
                      </a>
                    }
                  </div>
                </div>
              }
            </div>

            @if (mayOpen("/cart")) {
              <div class="mt-6 flex items-center gap-2.5">
                <div role="group" aria-label="Quantity" class="flex h-12 items-center rounded-full border border-input">
                  <button
                    type="button"
                    class="grid size-11 place-items-center rounded-full disabled:opacity-30"
                    aria-label="One less"
                    [disabled]="qty() <= 1"
                    (click)="qty.set(qty() - 1)"
                  >
                    <svg lucideMinus class="size-4"></svg>
                  </button>
                  <span class="min-w-[2ch] text-center text-sm font-medium tabular-nums" aria-live="polite">{{ qty() }}</span>
                  <button
                    type="button"
                    class="grid size-11 place-items-center rounded-full disabled:opacity-30"
                    aria-label="One more"
                    [disabled]="qty() >= p.stockQuantity"
                    (click)="qty.set(qty() + 1)"
                  >
                    <svg lucidePlus class="size-4"></svg>
                  </button>
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-lg hidden flex-1 md:inline-flex"
                  [disabled]="p.stockQuantity <= 0 || adding()"
                  (click)="add(p)"
                >
                  <svg lucideShoppingCart></svg>
                  {{ p.stockQuantity > 0 ? "Add to cart — " + formatMoney(p.price * qty()) : "Sold out" }}
                </button>
                <button
                  type="button"
                  class="btn btn-outline ml-auto size-12 p-0 md:ml-0"
                  [attr.aria-label]="'Save ' + p.name"
                  [attr.aria-pressed]="isSaved()"
                  (click)="shopping.toggleSaved(p)"
                >
                  <svg lucideHeart [class]="isSaved() ? 'animate-pop fill-red-500 text-red-500' : ''"></svg>
                </button>
              </div>
              <button
                type="button"
                class="btn btn-secondary btn-lg mt-2.5 w-full"
                [disabled]="p.stockQuantity <= 0 || adding()"
                (click)="buyNow(p)"
              >
                Buy now
              </button>
            }

            <ul class="mt-6 divide-y rounded-2xl border text-sm">
              <li class="flex items-center gap-4 p-4">
                <span class="grid size-9 shrink-0 place-items-center rounded-full bg-secondary"><svg lucideTruck class="size-4"></svg></span>
                <div class="flex-1">
                  @if (p.price * qty() >= freeShipping) {
                    <p class="font-medium">Free delivery</p>
                    <p class="text-xs text-muted-foreground">For every order from {{ formatMoney(freeShipping) }}</p>
                  } @else {
                    <p class="font-medium">Delivery for {{ formatMoney(shippingCost) }}</p>
                    <p class="text-xs text-muted-foreground">Free for orders from {{ formatMoney(freeShipping) }}</p>
                  }
                </div>
                <a routerLink="/shipping" class="text-xs font-medium underline underline-offset-4">Details</a>
              </li>
              @if (p.attributes?.shipsFast) {
                <li class="flex items-center gap-4 p-4">
                  <span class="grid size-9 shrink-0 place-items-center rounded-full bg-secondary"
                    ><svg lucidePackageCheck class="size-4"></svg
                  ></span>
                  <div>
                    <p class="font-medium">Ships fast</p>
                    <p class="text-xs text-muted-foreground">The seller sends it within two days</p>
                  </div>
                </li>
              }
            </ul>

            <div class="mt-6">
              @if (p.attributes?.features?.length) {
                <details class="border-b" open>
                  <summary class="fold">Highlights <svg lucidePlus class="size-4"></svg></summary>
                  <ul class="space-y-2 pb-5 text-sm">
                    @for (feature of p.attributes?.features; track feature) {
                      <li class="flex items-center gap-2.5">
                        <span class="grid size-5 place-items-center rounded-full bg-accent text-accent-foreground"
                          ><svg lucideCheck class="size-3"></svg
                        ></span>
                        {{ feature }}
                      </li>
                    }
                  </ul>
                </details>
              }
              <details class="border-b" open>
                <summary class="fold">Specifications <svg lucidePlus class="size-4"></svg></summary>
                <dl class="pb-4 text-sm">
                  @for (spec of specs(); track spec[0]) {
                    <div class="flex justify-between gap-6 border-t py-2.5 first:border-0 first:pt-0">
                      <dt class="text-muted-foreground">{{ spec[0] }}</dt>
                      <dd class="break-words text-right font-medium">{{ spec[1] }}</dd>
                    </div>
                  }
                </dl>
              </details>
              <details class="border-b">
                <summary class="fold">Delivery and payment <svg lucidePlus class="size-4"></svg></summary>
                <p class="pb-5 text-sm text-muted-foreground">
                  Delivery costs {{ formatMoney(shippingCost) }} and is free for orders from {{ formatMoney(freeShipping) }}. You
                  pay by card. Follow every step of your order under "Track order".
                </p>
              </details>
            </div>
          </section>
        </div>

        <app-product-reviews class="reveal mt-16 scroll-mt-24" [product]="p" />

        @if (related().length) {
          <section class="reveal mt-16" aria-labelledby="related">
            <div class="flex items-end justify-between gap-4">
              <h2 id="related" class="text-2xl font-semibold">You may also like</h2>
              <a
                routerLink="/products"
                [queryParams]="{ category: p.categoryId }"
                class="flex items-center gap-1 text-sm font-medium hover:underline"
                >View all <svg lucideChevronRight class="size-4"></svg
              ></a>
            </div>
            <div
              class="relative -mx-6 mt-6 flex snap-x scroll-px-6 gap-4 overflow-x-auto px-6 pb-2 md:mx-0 md:grid md:grid-cols-4 md:gap-5 md:overflow-visible md:px-0"
            >
              @for (r of related(); track r.id) {
                <app-product-card class="w-[70%] shrink-0 snap-start sm:w-[40%] md:w-auto" [product]="r" [category]="category()" />
              }
            </div>
          </section>
        }

        @if (mayOpen("/cart")) {
          <div class="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 border-t bg-background/95 px-4 py-2.5 backdrop-blur md:hidden">
            <div class="flex items-center gap-4">
              <p class="leading-tight">
                <span class="block text-[11px] text-muted-foreground">Total</span>
                <span class="font-semibold tabular-nums">{{ formatMoney(p.price * qty()) }}</span>
              </p>
              <button
                type="button"
                class="btn btn-primary h-11 flex-1"
                [disabled]="p.stockQuantity <= 0 || adding()"
                (click)="add(p)"
              >
                <svg lucideShoppingCart></svg> {{ p.stockQuantity > 0 ? "Add to cart" : "Sold out" }}
              </button>
            </div>
          </div>
        }
      </div>

      <dialog appDialog class="dialog max-w-3xl" [attr.aria-label]="'Pictures of ' + p.name" [(open)]="zoomed">
        <h2 class="pr-8 text-lg font-semibold">{{ p.name }}</h2>
        @let picture = pictures()[shown()];
        @if (picture.url) {
          <img class="max-h-[75vh] w-full rounded-xl object-contain" [src]="picture.url" [alt]="p.name" />
        } @else {
          <app-product-art ratio="wide" [seed]="picture.seed" [category]="p.categoryId" />
        }
        @if (pictures().length > 1) {
          <div class="flex items-center justify-center gap-4 text-sm tabular-nums">
            <button type="button" class="btn btn-outline btn-icon" aria-label="Picture before" (click)="turn(-1)">
              <svg lucideChevronLeft></svg>
            </button>
            <span aria-live="polite">{{ shown() + 1 }} / {{ pictures().length }}</span>
            <button type="button" class="btn btn-outline btn-icon" aria-label="Next picture" (click)="turn(1)">
              <svg lucideChevronRight></svg>
            </button>
          </div>
        }
      </dialog>
    } @else if (product.isError()) {
      <div class="container py-24 text-center">
        <h1 class="text-2xl font-semibold">This product is no longer available.</h1>
        <a routerLink="/products" class="btn btn-primary mt-6">See all products</a>
      </div>
    } @else {
      <div class="container pb-32 pt-5 md:pb-12" aria-busy="true">
        <div class="skeleton h-4 w-48"></div>
        <div class="mt-4 grid items-start gap-6 lg:grid-cols-[1.2fr_1fr] lg:gap-10">
          <div class="flex min-w-0 flex-col-reverse gap-3 md:flex-row">
            <div class="flex gap-2.5 md:w-[4.5rem] md:shrink-0 md:flex-col">
              @for (i of [1, 2, 3, 4]; track i) {
                <div class="skeleton aspect-square w-16 rounded-xl md:w-full"></div>
              }
            </div>
            <div class="skeleton aspect-square min-w-0 rounded-2xl md:flex-1"></div>
          </div>
          <div>
            <div class="skeleton h-10 w-32"></div>
            <div class="skeleton mt-2 h-9 w-3/4 md:h-10"></div>
            <div class="skeleton mt-3 h-5 w-1/2"></div>
            <div class="skeleton mt-4 h-20"></div>
            <div class="skeleton mt-5 h-9 w-32"></div>
            <div class="skeleton mt-12 h-12 rounded-full"></div>
            <div class="skeleton mt-2.5 h-12 rounded-full"></div>
            <div class="skeleton mt-6 h-36 rounded-2xl"></div>
          </div>
        </div>
      </div>
    }
  `,
})
export class ProductDetailPage {
  private readonly router = inject(Router);
  private readonly client = inject(QueryClient);
  protected readonly shopping = injectShopping();

  readonly id = input.required<string>();

  protected readonly SWATCHES = SWATCHES;
  protected readonly lowStock = LOW_STOCK;
  protected readonly freeShipping = FREE_SHIPPING;
  protected readonly shippingCost = SHIPPING_COST;
  protected readonly mayOpen = mayOpen;
  protected readonly formatMoney = formatMoney;
  protected readonly compact = compact;
  protected readonly colourOf = colourOf;
  protected readonly editionOf = editionOf;

  // A list that was shown before knows the product already, so its page is there at once.
  // Without one, the page stays up while another colour or edition loads.
  protected readonly product = injectQuery(() => ({
    queryKey: ["product", this.id()],
    queryFn: () => getProduct(this.id()),
    placeholderData: (before?: Product) => this.listed(this.id()) ?? before,
  }));
  protected readonly extras = injectQuery(() => ({
    queryKey: ["product-extras", this.id()],
    queryFn: () => getProductExtras(this.id()),
    placeholderData: keepPreviousData,
  }));
  private readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));
  private readonly sameCategory = injectQuery(() => {
    const category = this.product.data()?.categoryId;
    return {
      queryKey: ["related", category],
      // Some more than shown: this product and its other colours are left out.
      queryFn: () => browseProducts({ category: [category!], size: 12, sort: "ratingAverage,desc" }),
      enabled: Boolean(category),
    };
  });

  protected readonly qty = linkedSignal({ source: this.id, computation: () => 1 });
  protected readonly shown = linkedSignal({ source: this.id, computation: () => 0 });
  /** Another picture fades in. The first one does not: it grows out of the list. */
  protected readonly turned = linkedSignal<string, boolean>({
    source: this.id,
    computation: (_, before) => before !== undefined,
  });
  protected readonly zoomed = signal(false);
  protected readonly adding = signal(false);

  protected readonly category = computed(
    () => this.categories.data()?.find((c) => c.id === this.product.data()?.categoryId)?.name,
  );
  protected readonly before = computed(() => earlierPrice(this.product.data()!));
  protected readonly isSaved = computed(() => saved.has(this.product.data()!.id));
  protected readonly badge = computed(() => {
    const tag = this.product.data()?.attributes?.tags?.[0]?.replaceAll("-", " ");
    return tag && tag[0].toUpperCase() + tag.slice(1);
  });

  /** The photos, or soft tiles in their place. */
  protected readonly pictures = computed(() => {
    const { sku, imageUrls } = this.product.data()!;
    return imageUrls?.length
      ? imageUrls.map((url) => ({ url, seed: sku }))
      : ["", "-a", "-b", "-c"].map((end) => ({ url: null, seed: sku + end }));
  });

  /** Another colour keeps the edition where it can, and the other way round. */
  protected readonly colours = computed(() => choices(this.sorted(editionOf), colourOf));
  protected readonly editions = computed(() => choices(this.sorted(colourOf), editionOf));

  protected readonly specs = computed(() => {
    const { attributes, sku } = this.product.data()!;
    const rows: [string, string | undefined][] = [
      ["Brand", attributes?.brand],
      ["Edition", attributes?.edition],
      ["Material", attributes?.material],
      ["Colour", attributes?.colours?.join(", ")],
      ["Category", this.category()],
      ["Article number", sku],
    ];
    return rows.filter(([, value]) => value);
  });

  protected readonly related = computed(() => {
    const family = this.product.data()?.attributes?.family;
    return (this.sameCategory.data()?.content ?? [])
      .filter((p) => p.id !== this.id() && (!family || p.attributes?.family !== family))
      .slice(0, RELATED);
  });

  constructor() {
    seo(() => {
      const p = this.product.data();
      if (p) return { title: p.name, description: p.description.slice(0, 155), ogImage: p.imageUrls?.[0] };
      return this.product.isError() ? { title: "Product not found", noindex: true } : {};
    });
  }

  /** The options, those that share a trait with this product first. */
  private sorted(trait: (p: Product) => string | undefined): Product[] {
    const mine = trait(this.product.data()!);
    const variants = this.extras.data()?.variants ?? [];
    return [...variants.filter((v) => trait(v) === mine), ...variants.filter((v) => trait(v) !== mine)];
  }

  private listed(id: string): Product | undefined {
    return [["products"], ["related"]]
      .flatMap((queryKey) => this.client.getQueriesData<SpringPage<Product>>({ queryKey }))
      .flatMap(([, page]) => page?.content ?? [])
      .find((p) => p.id === id);
  }

  protected show(picture: number) {
    this.turned.set(true);
    this.shown.set(picture);
  }

  protected turn(by: number) {
    const { length } = this.pictures();
    this.show((this.shown() + by + length) % length);
  }

  protected toReviews() {
    document.getElementById("reviews")?.scrollIntoView({ behavior: "smooth" });
  }

  protected async share(p: Product) {
    const { href } = window.location;
    try {
      if (navigator.share) return await navigator.share({ title: p.name, url: href });
      await navigator.clipboard.writeText(href);
      toast.success("Link copied");
    } catch (err) {
      // Closing the share window is not a failure.
      if ((err as Error).name !== "AbortError") toast.error("Could not share. Copy the address of the page instead.");
    }
  }

  protected async add(p: Product): Promise<boolean> {
    this.adding.set(true);
    try {
      return await this.shopping.addToCart(p, this.qty());
    } finally {
      this.adding.set(false);
    }
  }

  protected async buyNow(p: Product) {
    if (await this.add(p)) void this.router.navigateByUrl("/checkout");
  }
}
