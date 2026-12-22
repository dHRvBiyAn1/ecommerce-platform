import { Component, inject, signal } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { LucideMinus, LucidePlus, LucideShoppingBag, LucideTrash2 } from "@lucide/angular";
import { OrderTotals } from "@/components/order-totals";
import { ProductArt } from "@/components/product-art";
import { toast } from "@/components/toaster";
import { errorMessage, formatMoney } from "@/lib/utils";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";

@Component({
  selector: "app-cart",
  imports: [LucideMinus, LucidePlus, LucideShoppingBag, LucideTrash2, OrderTotals, ProductArt, RouterLink],
  template: `
    @if (cart.lines().length === 0) {
      <div class="container py-24 text-center">
        <svg lucideShoppingBag class="mx-auto h-12 w-12 text-muted-foreground/50"></svg>
        <h1 class="mt-6 font-display text-3xl font-semibold tracking-tight">Your bag is empty</h1>
        <p class="mt-2 text-sm text-muted-foreground">Choose something worth keeping.</p>
        <a routerLink="/products" class="btn btn-accent mt-6">Browse products</a>
      </div>
    } @else {
      <div class="container py-12">
        <header class="mb-10">
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Bag</p>
          <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight">Review your selection</h1>
        </header>

        <div class="grid gap-10 lg:grid-cols-[1fr_22rem]">
          <ul class="divide-y rounded-xl border">
            @for (l of cart.lines(); track l.productId) {
              <li class="flex gap-4 p-4 sm:p-6">
                <a [routerLink]="['/products', l.productId]" class="shrink-0" [attr.aria-label]="l.name">
                  <app-product-art [seed]="l.sku || l.productId" class="h-24 w-24 sm:h-28 sm:w-28" />
                </a>
                <div class="flex flex-1 flex-col gap-2">
                  <div class="flex items-start justify-between">
                    <div>
                      <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">SKU · {{ l.sku }}</p>
                      <a
                        [routerLink]="['/products', l.productId]"
                        class="font-display text-base font-semibold tracking-tight hover:text-accent"
                        >{{ l.name }}</a
                      >
                    </div>
                    <button
                      type="button"
                      aria-label="Remove"
                      class="rounded p-2 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                      (click)="remove(l.productId)"
                    >
                      <svg lucideTrash2 class="h-4 w-4"></svg>
                    </button>
                  </div>
                  <div class="mt-auto flex items-center justify-between">
                    <div class="inline-flex items-center rounded-md border">
                      <button
                        type="button"
                        aria-label="Decrement"
                        class="grid h-8 w-8 place-items-center"
                        (click)="setQuantity(l.productId, l.quantity - 1)"
                      >
                        <svg lucideMinus class="h-4 w-4"></svg>
                      </button>
                      <span class="min-w-[3ch] px-2 text-center font-mono text-sm">{{ l.quantity }}</span>
                      <button
                        type="button"
                        aria-label="Increment"
                        class="grid h-8 w-8 place-items-center"
                        (click)="setQuantity(l.productId, l.quantity + 1)"
                      >
                        <svg lucidePlus class="h-4 w-4"></svg>
                      </button>
                    </div>
                    <span class="font-mono text-sm">{{ formatMoney(l.price * l.quantity) }}</span>
                  </div>
                </div>
              </li>
            }
          </ul>

          <div class="card h-fit space-y-4 p-6 lg:sticky lg:top-24">
            <h2 class="font-display text-lg font-semibold tracking-tight">Order summary</h2>
            <app-order-totals>
              @if (auth.isAuthenticated()) {
                <div class="flex gap-2">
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
                      Remove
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
                <div class="separator"></div>
              }
            </app-order-totals>
            <button type="button" class="btn btn-accent btn-lg w-full" (click)="checkout()">
              {{ auth.isAuthenticated() ? "Checkout" : "Sign in to checkout" }}
            </button>
            <button
              type="button"
              class="w-full text-xs text-muted-foreground underline-offset-4 hover:text-destructive hover:underline"
              (click)="cart.clear()"
            >
              Clear bag
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class CartPage {
  private readonly router = inject(Router);

  protected readonly auth = auth;
  protected readonly cart = cart;
  protected readonly formatMoney = formatMoney;
  protected readonly coupon = signal("");
  protected readonly applying = signal(false);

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

  protected checkout() {
    // The route guard sends guests to the login page and brings them back.
    void this.router.navigateByUrl("/checkout");
  }
}
