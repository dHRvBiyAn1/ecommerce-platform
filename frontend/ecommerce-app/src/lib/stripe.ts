import { DestroyRef, type ElementRef, afterNextRender, inject, signal, type Signal } from "@angular/core";
import { loadStripe, type Stripe, type StripeCardElement } from "@stripe/stripe-js";

let stripePromise: Promise<Stripe | null> | null = null;

async function getStripe() {
  const publishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
  if (!publishableKey) return null;
  stripePromise ??= loadStripe(publishableKey);
  return stripePromise;
}

export async function confirmPayment(clientSecret: string, card: StripeCardElement | null): Promise<void> {
  if (!clientSecret) throw new Error("Payment confirmation is unavailable");
  if (!card) throw new Error("Card details are not ready");
  const stripe = await getStripe();
  if (!stripe) throw new Error("Stripe is not configured");

  const result = await stripe.confirmCardPayment(clientSecret, { payment_method: { card } });
  if (result.error) throw new Error(result.error.message ?? "Payment confirmation failed");
  if (result.paymentIntent?.status !== "succeeded") {
    throw new Error("Payment confirmation is incomplete");
  }
}

/** Mounts Stripe's card field in the given element and removes it with the component. */
export function stripeCard(container: Signal<ElementRef<HTMLElement>>) {
  const card = signal<StripeCardElement | null>(null);
  const ready = signal(false);
  const error = signal<string | null>(null);
  let active = true;

  afterNextRender(async () => {
    try {
      const stripe = await getStripe();
      if (!active) return;
      if (!stripe) throw new Error("Stripe is not configured");
      const element = stripe.elements().create("card");
      card.set(element);
      element.on("ready", () => ready.set(true));
      element.on("change", (event) => error.set(event.error?.message ?? null));
      element.mount(container().nativeElement);
    } catch {
      error.set("Card details are unavailable");
    }
  });
  inject(DestroyRef).onDestroy(() => {
    active = false;
    card()?.destroy();
  });

  return { card, ready, error };
}
