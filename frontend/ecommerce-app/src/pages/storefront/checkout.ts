import { Component, type ElementRef, effect, inject, viewChild } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { z } from "zod";
import { createOrder } from "@/api/orders";
import { createPayment } from "@/api/payments";
import { Field } from "@/components/field";
import { OrderTotals } from "@/components/order-totals";
import { ProductArt } from "@/components/product-art";
import { Spinner } from "@/components/spinner";
import { toast } from "@/components/toaster";
import { confirmPayment, stripeCard } from "@/lib/stripe";
import { errorMessage, formatMoney } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import { auth } from "@/stores/auth";
import { cart, createPendingAttempt } from "@/stores/cart";

const Schema = z.object({
  fullName: z.string().min(2),
  phone: z.string().min(7),
  street: z.string().min(3),
  city: z.string().min(2),
  state: z.string().min(2),
  zipCode: z.string().min(3),
  country: z.string().min(2),
  notes: z.string(),
});

@Component({
  selector: "app-checkout",
  imports: [Field, FormField, OrderTotals, ProductArt, Spinner],
  template: `
    <div class="container py-12">
      <header class="mb-10">
        <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Checkout</p>
        <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight">Almost yours</h1>
      </header>

      <form class="grid gap-10 lg:grid-cols-[1fr_22rem]" (submit)="form.submit($event, placeOrder)">
        <div class="space-y-10 duration-500 animate-in fade-in-0 slide-in-from-bottom-2">
          <section>
            <p class="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">01</p>
            <h2 class="mt-1 font-display text-2xl font-semibold tracking-tight">Shipping address</h2>
            <div class="separator my-4"></div>
            <div class="grid gap-4 sm:grid-cols-2">
              <app-field label="Full name" class="sm:col-span-2" [error]="form.error(form.fields.fullName)">
                <input class="input" [formField]="form.fields.fullName" />
              </app-field>
              <app-field label="Phone" [error]="form.error(form.fields.phone)">
                <input class="input" [formField]="form.fields.phone" />
              </app-field>
              <app-field label="Country" [error]="form.error(form.fields.country)">
                <input class="input" [formField]="form.fields.country" />
              </app-field>
              <app-field label="Street" class="sm:col-span-2" [error]="form.error(form.fields.street)">
                <input class="input" [formField]="form.fields.street" />
              </app-field>
              <app-field label="City" [error]="form.error(form.fields.city)">
                <input class="input" [formField]="form.fields.city" />
              </app-field>
              <app-field label="State" [error]="form.error(form.fields.state)">
                <input class="input" [formField]="form.fields.state" />
              </app-field>
              <app-field label="ZIP / Postal code" [error]="form.error(form.fields.zipCode)">
                <input class="input" [formField]="form.fields.zipCode" />
              </app-field>
            </div>
          </section>

          <section>
            <p class="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">02</p>
            <h2 class="mt-1 font-display text-2xl font-semibold tracking-tight">Payment</h2>
            <div class="separator my-4"></div>
            <app-field label="Method"><input class="input" value="Card (Stripe)" readonly /></app-field>
            <p class="mt-3 text-xs text-muted-foreground">
              Payment is processed by our secure gateway. We never see your card number.
            </p>
            <div class="space-y-1.5">
              <span class="label" id="card-label">Card details</span>
              <div
                #cardField
                role="group"
                aria-labelledby="card-label"
                aria-describedby="card-error"
                [attr.aria-busy]="!card.ready()"
                class="min-h-10 rounded-md border border-input px-3 py-3"
              ></div>
              @if (card.error()) {
                <p id="card-error" class="text-xs text-destructive" role="alert">{{ card.error() }}</p>
              } @else if (!card.ready()) {
                <p class="text-xs text-muted-foreground" role="status">Loading secure card field…</p>
              }
            </div>
          </section>

          <section>
            <p class="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">03</p>
            <h2 class="mt-1 font-display text-2xl font-semibold tracking-tight">Notes (optional)</h2>
            <div class="separator my-4"></div>
            <textarea
              class="textarea"
              aria-label="Notes"
              placeholder="Anything for the seller?"
              [formField]="form.fields.notes"
            ></textarea>
          </section>
        </div>

        <div class="card h-fit space-y-4 p-6 lg:sticky lg:top-24">
          <h2 class="font-display text-lg font-semibold tracking-tight">Summary</h2>
          <ul class="max-h-72 space-y-3 overflow-auto pr-1 scrollbar-thin">
            @for (l of cart.lines(); track l.productId) {
              <li class="flex items-center gap-3">
                <app-product-art [seed]="l.sku || l.productId" class="h-12 w-12" />
                <div class="min-w-0 flex-1">
                  <div class="truncate text-sm font-medium">{{ l.name }}</div>
                  <div class="text-xs text-muted-foreground">× {{ l.quantity }}</div>
                </div>
                <span class="font-mono text-sm">{{ formatMoney(l.price * l.quantity) }}</span>
              </li>
            }
          </ul>
          <div class="separator"></div>
          <app-order-totals />
          <button type="submit" class="btn btn-accent btn-lg w-full" [disabled]="form.saving() || !card.ready()">
            @if (form.saving()) {
              <app-spinner />
            } @else {
              Place order
            }
          </button>
          <p class="text-center text-xs text-muted-foreground">By placing your order you agree to our terms.</p>
        </div>
      </form>
    </div>
  `,
})
export class CheckoutPage {
  private readonly router = inject(Router);
  private readonly cardField = viewChild.required<ElementRef<HTMLElement>>("cardField");

  protected readonly cart = cart;
  protected readonly formatMoney = formatMoney;
  protected readonly card = stripeCard(this.cardField);
  protected readonly form = zodForm(Schema, {
    fullName: auth.user()?.displayName ?? "",
    phone: "",
    street: "",
    city: "",
    state: "",
    zipCode: "",
    country: "IN",
    notes: "",
  });

  constructor() {
    // The payment was started, but its secret is gone after a reload. The order page follows it up.
    effect(() => {
      const pending = cart.pendingAttempt();
      if (!this.form.saving() && pending?.orderId && pending.paymentId && !pending.clientSecret) {
        void this.router.navigate(["/order-success", pending.orderId], { replaceUrl: true });
      }
    });
  }

  protected readonly placeOrder = async ({ notes, ...address }: z.infer<typeof Schema>) => {
    try {
      if (cart.lines().length === 0) throw new Error("Your bag is empty");
      const attempt = cart.pendingAttempt() ?? createPendingAttempt();
      cart.setPendingAttempt(attempt);

      const order = await createOrder(
        {
          items: cart.lines().map((l) => ({ productId: l.productId, quantity: l.quantity })),
          couponCode: cart.couponCode() || undefined,
          shippingAddress: address,
          billingAddress: address,
          paymentMethod: "card",
          notes,
        },
        attempt.idempotencyKey,
      );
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
