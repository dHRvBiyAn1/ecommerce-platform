import { computed } from "@angular/core";
import * as cartApi from "@/api/cart";
import type { Cart, CartItem, Product } from "@/api/types";
import { persisted } from "@/lib/persisted";
import { auth } from "./auth";

/** The bag: a copy of the server cart when signed in, only local for guests. */
export interface CartLine {
  productId: string;
  sku: string;
  name: string;
  price: number;
  quantity: number;
  imageUrl?: string | null;
}

export interface PendingCheckoutAttempt {
  idempotencyKey: string;
  orderId?: string;
  paymentId?: string;
  /** What was ordered. Only in memory, so it is gone after a reload. */
  request?: string;
}

export const createPendingAttempt = (orderId?: string, paymentId?: string): PendingCheckoutAttempt => ({
  idempotencyKey: crypto.randomUUID(),
  orderId,
  paymentId,
});

export const FREE_SHIPPING = 499;
export const SHIPPING_COST = 49;
const TAX_RATE = 0.18;

const EMPTY = {
  lines: [] as CartLine[],
  couponCode: null as string | null,
  discountAmount: 0,
  pendingAttempt: null as PendingCheckoutAttempt | null,
};

const { state, patch } = persisted("ecom-cart-v2", EMPTY, ({ lines, pendingAttempt }) => ({
  lines,
  // The request holds the address, so it is never written to storage.
  pendingAttempt: pendingAttempt && {
    idempotencyKey: pendingAttempt.idempotencyKey,
    orderId: pendingAttempt.orderId,
    paymentId: pendingAttempt.paymentId,
  },
}));

const mapItem = (item: CartItem): CartLine => ({
  productId: item.productId,
  sku: item.sku,
  name: item.productName,
  price: item.unitPrice,
  quantity: item.quantity,
  imageUrl: item.imageUrl,
});

const load = (server: Cart) =>
  patch({
    lines: server.items?.map(mapItem) ?? [],
    couponCode: server.appliedCouponCode ?? null,
    discountAmount: server.appliedDiscountAmount ?? 0,
  });

const lines = (): CartLine[] => (Array.isArray(state().lines) ? state().lines : []);

/** What the bag costs, for display. The order service works out the real amounts. */
const totals = computed(() => {
  const subtotal = lines().reduce((sum, l) => sum + (l.price || 0) * (l.quantity || 0), 0);
  const tax = subtotal * TAX_RATE;
  const shipping = subtotal >= FREE_SHIPPING ? 0 : SHIPPING_COST;
  const discount = state().discountAmount || 0;
  return { subtotal, tax, shipping, discount, total: Math.max(0, subtotal + tax + shipping - discount) };
});

export const cart = {
  lines,
  couponCode: () => state().couponCode,
  pendingAttempt: () => state().pendingAttempt,
  setPendingAttempt: (pendingAttempt: PendingCheckoutAttempt | null) => patch({ pendingAttempt }),
  totalItems: () => lines().reduce((sum, l) => sum + (l.quantity || 0), 0),
  totals,

  async fetch(): Promise<void> {
    if (!auth.isAuthenticated()) return;
    try {
      load(await cartApi.getCart());
    } catch (err) {
      console.error("Failed to fetch cart", err);
    }
  },

  /** After a sign-in: what the guest had in the bag joins what the server knows. */
  async merge(): Promise<void> {
    const guest = lines();
    await cart.fetch();
    for (const l of guest) {
      if (lines().some((line) => line.productId === l.productId)) continue;
      try {
        load(
          await cartApi.addItem({
            productId: l.productId,
            sku: l.sku,
            productName: l.name,
            imageUrl: l.imageUrl ?? null,
            unitPrice: l.price,
            quantity: l.quantity,
          }),
        );
      } catch (err) {
        console.error("Failed to keep a guest's product", err);
      }
    }
  },

  async add(product: Product, quantity = 1): Promise<void> {
    if (auth.isAuthenticated()) {
      load(
        await cartApi.addItem({
          productId: product.id,
          sku: product.sku,
          productName: product.name,
          imageUrl: product.imageUrls?.[0] ?? null,
          unitPrice: product.price,
          quantity,
        }),
      );
      return;
    }
    const existing = lines().some((l) => l.productId === product.id);
    patch({
      lines: existing
        ? lines().map((l) => (l.productId === product.id ? { ...l, quantity: l.quantity + quantity } : l))
        : [
            ...lines(),
            {
              productId: product.id,
              sku: product.sku,
              name: product.name,
              price: product.price,
              quantity,
              imageUrl: product.imageUrls?.[0],
            },
          ],
    });
  },

  async setQuantity(productId: string, quantity: number): Promise<void> {
    if (auth.isAuthenticated()) return load(await cartApi.updateQuantity(productId, quantity));
    if (quantity <= 0) return cart.remove(productId);
    patch({ lines: lines().map((l) => (l.productId === productId ? { ...l, quantity } : l)) });
  },

  async remove(productId: string): Promise<void> {
    if (auth.isAuthenticated()) return load(await cartApi.removeItem(productId));
    patch({ lines: lines().filter((l) => l.productId !== productId) });
  },

  async clear(): Promise<void> {
    if (auth.isAuthenticated()) {
      try {
        await cartApi.clearCart();
      } catch (err) {
        console.error("Failed to clear cart", err);
      }
    }
    patch(EMPTY);
  },

  async applyCoupon(code: string): Promise<void> {
    if (!auth.isAuthenticated()) throw new Error("Must be logged in to apply a coupon.");
    load(await cartApi.applyCoupon(code));
  },

  async removeCoupon(): Promise<void> {
    if (auth.isAuthenticated()) return load(await cartApi.removeCoupon());
    patch({ couponCode: null, discountAmount: 0 });
  },
};
