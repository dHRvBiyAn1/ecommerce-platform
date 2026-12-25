import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
  LucideArrowRight,
  LucideHeart,
  LucideLock,
  LucideMinus,
  LucidePlus,
  LucideShoppingCart,
  LucideTrash2,
  LucideTruck,
} from "@lucide/angular";
import { getProduct } from "@/api/products";
import { OrderTotals } from "@/components/order-totals";
import { ProductArt } from "@/components/product-art";
import { toast } from "@/components/toaster";
import { seo } from "@/lib/seo";
import { injectShopping } from "@/lib/shopping";
import { errorMessage, formatMoney } from "@/lib/utils";
import { auth } from "@/stores/auth";
import { FREE_SHIPPING, cart } from "@/stores/cart";
import { saved } from "@/stores/saved";

@Component({
  selector: "app-cart",
  imports: [
    LucideArrowRight,
    LucideHeart,
    LucideLock,
    LucideMinus,
    LucidePlus,
    LucideShoppingCart,
    LucideTrash2,
    LucideTruck,
    OrderTotals,
    ProductArt,
    RouterLink,
  ],
  template: `
    @if (cart.lines().length === 0) {
      <div class="container py-20 text-center md:py-28">
        <span class="mx-auto grid size-16 place-items-center rounded-full bg-secondary">
          <svg lucideShoppingCart class="size-6 text-muted-foreground"></svg>
        </span>
        <h1 class="mt-6 text-3xl font-semibold">Your cart is empty</h1>
        <p class="mt-2 text-muted-foreground">Choose something worth keeping.</p>
        <div class="mt-6 flex justify-center gap-3">
          <a routerLink="/products" class="btn btn-primary">Browse products</a>
          @if (saved.items().length > 0) {
            <a routerLink="/account/saved" class="btn btn-outline">Saved products ({{ saved.items().length }})</a>
          }
        </div>
      </div>
    } @else {
      <div class="container py-8 md:py-10">
        <div class="flex items-baseline justify-between gap-4">
          <h1 class="text-3xl font-semibold">
            Cart
            <span class="text-sm font-normal tracking-normal text-muted-foreground"
              >{{ cart.totalItems() }} {{ cart.totalItems() === 1 ? "item" : "items" }}</span
            >
          </h1>
          <button
            type="button"
            class="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            (click)="cart.clear()"
          >
            Clear cart
          </button>
        </div>

        <div class="mt-6 grid gap-8 lg:grid-cols-[1fr_24rem] lg:gap-12">
          <div>
            <div class="rounded-2xl bg-secondary p-5">
              <p class="flex items-center gap-2 text-sm font-medium" role="status">
                <svg lucideTruck class="size-4 shrink-0"></svg>
                @if (missing() > 0) {
                  <span>Add {{ formatMoney(missing()) }} more for free delivery</span>
                } @else {
                  <span>You get free delivery</span>
                }
              </p>
              <div class="mt-3 h-1.5 overflow-hidden rounded-full bg-background">
                <div
                  class="h-full origin-left rounded-full bg-accent transition-transform duration-500"
                  [style.transform]="'scaleX(' + reached() + ')'"
                ></div>
              </div>
            </div>

            <ul class="stagger divide-y">
              @for (l of cart.lines(); track l.productId) {
                <li
                  class="flex gap-4 py-6 sm:gap-5"
                  animate.leave="pointer-events-none animate-out fade-out-0 slide-out-to-left-4 fill-mode-forwards !delay-0"
                >
                  <a [routerLink]="['/products', l.productId]" class="group shrink-0" [attr.aria-label]="l.name">
                    <app-product-art [seed]="l.sku || l.productId" [imageUrl]="l.imageUrl" class="w-24 sm:w-28" />
                  </a>
                  <div class="flex min-w-0 flex-1 flex-col">
                    <div class="flex items-start justify-between gap-4">
                      <div class="min-w-0">
                        <a [routerLink]="['/products', l.productId]" class="font-medium hover:underline">{{ l.name }}</a>
                        <p class="mt-0.5 text-sm text-muted-foreground">{{ formatMoney(l.price) }} each</p>
                      </div>
                      <span class="font-semibold tabular-nums">{{ formatMoney(l.price * l.quantity) }}</span>
                    </div>
                    <div class="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 text-sm">
                      <div class="inline-flex h-10 items-center rounded-full border">
                        <button
                          type="button"
                          aria-label="Decrement"
                          class="grid size-10 place-items-center rounded-full hover:bg-secondary"
                          (click)="setQuantity(l.productId, l.quantity - 1)"
                        >
                          <svg lucideMinus class="size-4"></svg>
                        </button>
                        <span class="min-w-6 text-center font-medium tabular-nums">{{ l.quantity }}</span>
                        <button
                          type="button"
                          aria-label="Increment"
                          class="grid size-10 place-items-center rounded-full hover:bg-secondary"
                          (click)="setQuantity(l.productId, l.quantity + 1)"
                        >
                          <svg lucidePlus class="size-4"></svg>
                        </button>
                      </div>
                      <button type="button" [class]="action" (click)="saveForLater(l.productId)">
                        <svg lucideHeart class="size-4"></svg> Save for later
                      </button>
                      <button type="button" [class]="action" (click)="remove(l.productId)">
                        <svg lucideTrash2 class="size-4"></svg> Remove
                      </button>
                    </div>
                  </div>
                </li>
              }
            </ul>
          </div>

          <div class="card h-fit space-y-5 p-6 lg:sticky lg:top-24">
            <h2 class="text-lg font-semibold">Order summary</h2>
            <app-order-totals>
              @if (auth.isAuthenticated()) {
                <div class="flex gap-2 border-t pt-4">
                  <input
                    class="input"
                    placeholder="Coupon code"
                    aria-label="Coupon code"
                    [value]="cart.couponCode() || coupon()"
                    [disabled]="!!cart.couponCode() || applying()"
                    (input)="coupon.set($any($event.target).value)"
                  />
                  @if (cart.couponCode()) {
                    <button type="button" class="btn btn-outline" [disabled]="applying()" (click)="removeCoupon()">
                      Remove coupon
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="btn btn-outline"
                      [disabled]="applying() || !coupon().trim()"
                      (click)="applyCoupon()"
                    >
                      Apply
                    </button>
                  }
                </div>
              }
            </app-order-totals>
            <!-- The route guard sends guests to the login page and brings them back. -->
            <a routerLink="/checkout" class="btn btn-primary btn-lg w-full">
              {{ auth.isAuthenticated() ? "Checkout" : "Sign in to checkout" }} <svg lucideArrowRight></svg>
            </a>
            <p class="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <svg lucideLock class="size-3.5"></svg> Secure payment by Razorpay
            </p>
          </div>
        </div>
      </div>
    }
  `,
})
export class CartPage {
  private readonly shopping = injectShopping();

  protected readonly auth = auth;
  protected readonly cart = cart;
  protected readonly formatMoney = formatMoney;
  protected readonly coupon = signal("");
  protected readonly applying = signal(false);
  protected readonly saved = saved;
  protected readonly action =
    "inline-flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground";

  /** What is missing for free delivery, and how far it is from 0 to 1. */
  protected readonly missing = computed(() => Math.max(0, FREE_SHIPPING - cart.totals().subtotal));
  protected readonly reached = computed(() => 1 - this.missing() / FREE_SHIPPING);

  constructor() {
    seo({ title: "Cart", noindex: true });
  }

  protected async saveForLater(productId: string) {
    if (this.shopping.needsSignIn("Sign in to save products")) return;
    try {
      if (!saved.has(productId)) await saved.toggle(await getProduct(productId));
      await cart.remove(productId);
      toast.success("Moved to your saved products");
    } catch (err) {
      toast.error(errorMessage(err, "Could not save this product"));
    }
  }

  protected async remove(productId: string) {
    await cart
      .remove(productId)
      .catch((err: unknown) => toast.error(errorMessage(err, "Failed to remove item")));
  }

  protected async setQuantity(productId: string, quantity: number) {
    await cart
      .setQuantity(productId, quantity)
      .catch((err: unknown) => toast.error(errorMessage(err, "Failed to update quantity")));
  }

  protected async applyCoupon() {
    this.applying.set(true);
    try {
      await cart.applyCoupon(this.coupon());
      toast.success("Coupon applied");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to apply coupon"));
    } finally {
      this.applying.set(false);
    }
  }

  protected async removeCoupon() {
    this.applying.set(true);
    try {
      await cart.removeCoupon();
      this.coupon.set("");
      toast.success("Coupon removed");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to remove coupon"));
    } finally {
      this.applying.set(false);
    }
  }
}
