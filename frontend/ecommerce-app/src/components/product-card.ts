import { Component, computed, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideCheck, LucideGitCompareArrows, LucideHeart, LucidePlus } from "@lucide/angular";
import type { Product } from "@/api/types";
import { ProductArt } from "@/components/product-art";
import { Stars } from "@/components/stars";
import { toast } from "@/components/toaster";
import { mayOpen } from "@/lib/menus";
import { injectShopping } from "@/lib/shopping";
import { earlierPrice, formatMoney } from "@/lib/utils";
import { COMPARE_MAX, compare } from "@/stores/compare";
import { saved } from "@/stores/saved";

const NEW_FOR = 30 * 24 * 60 * 60 * 1000;
const LOW_STOCK = 5;

/** A product in the shop: picture, rating, price, and buttons to save, compare and buy it. */
@Component({
  selector: "app-product-card",
  imports: [LucideCheck, LucideGitCompareArrows, LucideHeart, LucidePlus, ProductArt, RouterLink, Stars],
  host: { class: "group flex min-w-0", "[class]": "list() ? 'gap-4 sm:gap-6' : 'flex-col gap-3'" },
  template: `
    @let p = product();
    <div class="relative" [attr.data-photo]="p.id" [class]="list() ? 'w-32 shrink-0 sm:w-52' : ''">
      <a [routerLink]="['/products', p.id]" tabindex="-1" aria-hidden="true">
        <app-product-art [seed]="p.sku || p.id" ratio="wide" [category]="p.categoryId" [imageUrl]="p.imageUrls?.[0]" />
      </a>
      @if (badge(); as b) {
        <span class="badge pointer-events-none absolute left-2.5 top-2.5 font-semibold" [class]="b.look">{{ b.text }}</span>
      }
      <div class="absolute right-2 top-2 flex flex-col gap-1.5">
        @if (mayOpen("/account/saved")) {
          <button
            type="button"
            class="grid size-9 place-items-center rounded-full bg-white text-[#0C0F19] shadow-sm transition-transform hover:scale-105 active:scale-95"
            [attr.aria-label]="'Save ' + p.name"
            [attr.aria-pressed]="isSaved()"
            (click)="shopping.toggleSaved(p)"
          >
            <svg lucideHeart class="size-4" [class]="isSaved() ? 'animate-pop fill-red-500 text-red-500' : ''"></svg>
          </button>
        }
        <button
          type="button"
          class="grid size-9 place-items-center rounded-full shadow-sm transition focus-visible:opacity-100 active:scale-95 group-hover:opacity-100 aria-pressed:opacity-100 [@media(hover:hover)]:opacity-0"
          [class]="isCompared() ? 'bg-accent text-accent-foreground' : 'bg-white text-[#0C0F19]'"
          [attr.aria-label]="'Compare ' + p.name"
          [attr.aria-pressed]="isCompared()"
          (click)="toggleCompare()"
        >
          <svg lucideGitCompareArrows class="size-4"></svg>
        </button>
      </div>
    </div>

    <div class="flex min-w-0 flex-1 flex-col">
      <p class="text-[11px] uppercase tracking-wide text-muted-foreground">{{ category() }}</p>
      <h3 class="mt-1 truncate text-sm font-medium tracking-tight">
        <a [routerLink]="['/products', p.id]" class="hover:underline">{{ p.name }}</a>
      </h3>
      <p class="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        <app-stars [rating]="p.ratingAverage ?? 0" />
        @if (p.ratingCount) {
          <span><span class="sr-only">Rated </span>{{ p.ratingAverage?.toFixed(1) }} ({{ p.ratingCount }})</span>
        } @else {
          <span>No reviews</span>
        }
      </p>
      @if (list()) {
        <p class="mt-2 line-clamp-2 max-w-prose text-sm text-muted-foreground">{{ p.description }}</p>
      }
      <div class="mt-auto flex items-center gap-2 pt-1.5">
        <span class="font-semibold tabular-nums tracking-tight">{{ formatMoney(p.price) }}</span>
        @if (before(); as price) {
          <s class="text-xs tabular-nums text-muted-foreground"><span class="sr-only">Before </span>{{ formatMoney(price) }}</s>
        }
        @if (mayOpen("/cart")) {
          <button
            type="button"
            class="btn btn-primary ml-auto size-8 shrink-0 p-0"
            [attr.aria-label]="'Add ' + p.name + ' to cart'"
            [disabled]="p.stockQuantity <= 0 || adding()"
            (click)="addToCart()"
          >
            @if (added()) {
              <svg lucideCheck class="animate-pop"></svg>
            } @else {
              <svg lucidePlus></svg>
            }
          </button>
        }
      </div>
    </div>
  `,
})
export class ProductCard {
  protected readonly shopping = injectShopping();

  readonly product = input.required<Product>();
  /** The name of its category. */
  readonly category = input<string>();
  /** One wide row instead of a tile. */
  readonly list = input(false);

  protected readonly mayOpen = mayOpen;
  protected readonly formatMoney = formatMoney;
  protected readonly isSaved = computed(() => saved.has(this.product().id));
  protected readonly isCompared = computed(() => compare.has(this.product().id));
  protected readonly before = computed(() => earlierPrice(this.product()));
  protected readonly adding = signal(false);
  protected readonly added = signal(false);

  protected readonly badge = computed(() => {
    const p = this.product();
    const before = this.before();
    const tag = p.attributes?.tags?.[0];
    if (p.stockQuantity <= 0) return { text: "Sold out", look: "bg-white text-[#0C0F19]" };
    if (before) return { text: `-${Math.round((1 - p.price / before) * 100)}%`, look: "badge-accent" };
    if (tag) return { text: tag[0].toUpperCase() + tag.slice(1).replaceAll("-", " "), look: "badge-accent" };
    if (p.createdAt && Date.now() - Date.parse(p.createdAt) < NEW_FOR)
      return { text: "New", look: "bg-[#0C0F19] text-white" };
    if (p.stockQuantity < LOW_STOCK) return { text: `Only ${p.stockQuantity} left`, look: "bg-white text-[#0C0F19]" };
    return null;
  });

  protected toggleCompare() {
    if (compare.isFull() && !this.isCompared()) return toast.error(`You can compare up to ${COMPARE_MAX} products`);
    compare.toggle(this.product());
  }

  protected async addToCart() {
    this.adding.set(true);
    if (await this.shopping.addToCart(this.product())) {
      this.added.set(true);
      setTimeout(() => this.added.set(false), 1500);
    }
    this.adding.set(false);
  }
}

/** The shape of a product card while the products load. */
@Component({
  selector: "app-product-card-skeleton",
  host: { class: "flex min-w-0", "aria-hidden": "true", "[class]": "list() ? 'gap-4 sm:gap-6' : 'flex-col gap-3'" },
  template: `
    <div class="skeleton aspect-[11/10] rounded-xl" [class]="list() ? 'w-32 shrink-0 sm:w-52' : ''"></div>
    <div class="flex min-w-0 flex-1 flex-col">
      <div class="skeleton h-3 w-1/4"></div>
      <div class="skeleton mt-2.5 h-4 w-2/3"></div>
      <div class="skeleton mt-2 h-3 w-1/2"></div>
      <div class="mt-auto flex items-center justify-between pt-2.5">
        <div class="skeleton h-5 w-1/3"></div>
        <div class="skeleton size-8 rounded-full"></div>
      </div>
    </div>
  `,
})
export class ProductCardSkeleton {
  readonly list = input(false);
}
