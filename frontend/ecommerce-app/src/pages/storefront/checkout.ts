import { Component, type ElementRef, effect, inject, viewChild } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import { LucideChevronLeft, LucideLock } from "@lucide/angular";
import { z } from "zod";
import { createOrder } from "@/api/orders";
import { createPayment } from "@/api/payments";
import { AddressFields, AddressSchema, filled } from "@/components/address-fields";
import { OrderTotals } from "@/components/order-totals";
import { ProductArt } from "@/components/product-art";
import { Spinner } from "@/components/spinner";
import { toast } from "@/components/toaster";
import { seo } from "@/lib/seo";
import { confirmPayment, stripeCard } from "@/lib/stripe";
import { errorMessage, formatMoney } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import { auth } from "@/stores/auth";
import { cart, createPendingAttempt } from "@/stores/cart";

const Schema = z.object({ address: AddressSchema, notes: z.string() });

@Component({
  selector: "app-checkout",
  imports: [
    AddressFields,
    FormField,
    LucideChevronLeft,
    LucideLock,
    OrderTotals,
    ProductArt,
    RouterLink,
    Spinner,
  ],
  template: `
    <div class="container py-8 md:py-10">
      <a routerLink="/cart" class="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <svg lucideChevronLeft class="size-4"></svg> Back to cart
      </a>
      <h1 class="mt-3 text-3xl font-semibold">Checkout</h1>

      <form class="mt-6 grid gap-8 lg:grid-cols-[1fr_24rem] lg:gap-12" (submit)="form.submit($event, placeOrder)">
        <div class="stagger space-y-5">
          <section class="card p-6">
            <h2 class="flex items-center gap-3 text-lg font-semibold"><span [class]="number">1</span> Delivery address</h2>
            <div class="mt-5 grid gap-4 sm:grid-cols-2">
              <app-address-fields [fields]="form.fields.address" [error]="form.error" />
            </div>
            @if (billing; as b) {
              <p class="mt-5 rounded-xl bg-secondary px-4 py-3 text-sm text-muted-foreground">
                Billed to {{ b.fullName }}, {{ b.street }}, {{ b.city }}.
                <a routerLink="/account/profile" class="text-foreground underline underline-offset-4">Change</a>
              </p>
            }
          </section>

          <section class="card p-6">
            <h2 class="flex items-center gap-3 text-lg font-semibold"><span [class]="number">2</span> Payment</h2>
            <div class="mt-5 space-y-2">
              <span class="label" id="card-label">Card details</span>
              <!-- White in the dark mode too: Stripe writes dark text. -->
              <div
                #cardField
                role="group"
                aria-labelledby="card-label"
                aria-describedby="card-error"
                [attr.aria-busy]="!card.ready()"
                class="min-h-11 rounded-lg border border-input bg-white px-3 py-3 text-[#0C0F19]"
              ></div>
              @if (card.error()) {
                <p id="card-error" class="text-xs text-destructive" role="alert">{{ card.error() }}</p>
              } @else if (!card.ready()) {
                <p class="text-xs text-muted-foreground" role="status">Loading secure card field…</p>
              }
              <p class="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                <svg lucideLock class="size-3.5 shrink-0"></svg> Stripe handles the payment. We never see your card number.
              </p>
            </div>
          </section>

          <section class="card p-6">
            <h2 class="flex items-center gap-3 text-lg font-semibold">
              <span [class]="number">3</span> Note for the seller
              <span class="text-sm font-normal tracking-normal text-muted-foreground">Optional</span>
            </h2>
            <textarea
              class="textarea mt-5"
              aria-label="Notes"
              placeholder="Anything the seller should know?"
              [formField]="form.fields.notes"
            ></textarea>
          </section>
        </div>

        <div class="card h-fit space-y-5 p-6 lg:sticky lg:top-24">
          <h2 class="text-lg font-semibold">Your order</h2>
          <ul class="max-h-72 space-y-3 overflow-auto scrollbar-thin">
            @for (l of cart.lines(); track l.productId) {
              <li class="flex items-center gap-3 text-sm">
                <app-product-art [seed]="l.sku || l.productId" [imageUrl]="l.imageUrl" class="w-14 shrink-0" />
                <div class="min-w-0 flex-1">
                  <p class="truncate font-medium">{{ l.name }}</p>
                  <p class="text-muted-foreground">{{ l.quantity }} × {{ formatMoney(l.price) }}</p>
                </div>
                <span class="tabular-nums">{{ formatMoney(l.price * l.quantity) }}</span>
              </li>
            }
          </ul>
          <app-order-totals class="border-t pt-5" />
          <button type="submit" class="btn btn-primary btn-lg w-full" [disabled]="form.saving() || !card.ready()">
            @if (form.saving()) {
              <app-spinner class="text-current" />
            } @else {
              Place order
            }
          </button>
        </div>
      </form>
    </div>
  `,
})
export class CheckoutPage {
  private readonly router = inject(Router);
  private readonly profile = auth.user();
  protected readonly billing = this.profile?.billingAddress?.street ? this.profile.billingAddress : null;
  protected readonly number =
    "grid size-7 place-items-center rounded-full bg-primary text-xs font-semibold tracking-normal text-primary-foreground";
  private readonly cardField = viewChild.required<ElementRef<HTMLElement>>("cardField");

  protected readonly cart = cart;
  protected readonly formatMoney = formatMoney;
  protected readonly card = stripeCard(this.cardField);
  protected readonly form = zodForm(Schema, {
    address: {
      ...filled(this.profile?.shippingAddress),
      fullName: this.profile?.shippingAddress?.fullName ?? this.profile?.displayName ?? "",
      phone: this.profile?.shippingAddress?.phone ?? this.profile?.phone ?? "",
    },
    notes: "",
  });

  constructor() {
    seo({ title: "Checkout", noindex: true });
    // The payment was started, but its secret is gone after a reload. The order page follows it up.
    effect(() => {
      const pending = cart.pendingAttempt();
      if (!this.form.saving() && pending?.orderId && pending.paymentId && !pending.clientSecret) {
        void this.router.navigate(["/order-success", pending.orderId], { replaceUrl: true });
      }
    });
  }

  protected readonly placeOrder = async ({ notes, address }: z.infer<typeof Schema>) => {
    try {
      if (cart.lines().length === 0) throw new Error("Your cart is empty");
      const wanted = {
        items: cart.lines().map((l) => ({ productId: l.productId, quantity: l.quantity })),
        couponCode: cart.couponCode() || undefined,
        shippingAddress: address,
        billingAddress: this.billing ?? address,
        paymentMethod: "card",
        notes,
      };
      // After a change to the cart or the address, the old order must not be paid.
      const request = JSON.stringify(wanted);
      const last = cart.pendingAttempt();
      let attempt = last?.request === request ? last : { ...createPendingAttempt(), request };
      cart.setPendingAttempt(attempt);

      let order = await createOrder(wanted, attempt.idempotencyKey);
      if (order.status === "CANCELLED") {
        // It was not paid in time, so this is a new order.
        attempt = { ...createPendingAttempt(), request };
        cart.setPendingAttempt(attempt);
        order = await createOrder(wanted, attempt.idempotencyKey);
      }
      const initiated = await createPayment(
        {
          orderId: order.id,
          orderNumber: order.orderNumber,
          paymentMethod: "card",
          amount: order.totalAmount,
          currency: order.currency,
          description: `Order ${order.orderNumber}`,
        },
        attempt.idempotencyKey,
      );
      const clientSecret = initiated.clientSecret ?? attempt.clientSecret;
      cart.setPendingAttempt({ ...attempt, orderId: order.id, paymentId: initiated.payment.id, clientSecret });
      if (!clientSecret) throw new Error("Payment confirmation is unavailable after reload");

      await confirmPayment(clientSecret, this.card.card());
      toast.success("Order placed");
      await this.router.navigate(["/order-success", order.id], { replaceUrl: true });
    } catch (err) {
      toast.error(errorMessage(err, "Failed to place order"));
    }
  };
}
