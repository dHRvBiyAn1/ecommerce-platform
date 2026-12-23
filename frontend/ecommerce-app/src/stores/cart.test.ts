import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import type { Product } from "@/api/types";
import { auth } from "@/stores/auth";
import { cart, createPendingAttempt } from "@/stores/cart";
import { CUSTOMER_TOKEN } from "@/test/open";
import { server } from "@/test/server";

const lamp = { id: "product-1", sku: "LAMP", name: "Lamp", price: 100 } as Product;
const serverCart = {
  id: "cart-1",
  items: [{ productId: "product-1", sku: "LAMP", productName: "Lamp", unitPrice: 100, quantity: 2 }],
  appliedCouponCode: "SAVE10",
  appliedDiscountAmount: 10,
};

it("keeps a guest's bag in the browser", async () => {
  await cart.add(lamp, 2);
  await cart.add(lamp);

  expect(cart.lines()).toEqual([{ productId: "product-1", sku: "LAMP", name: "Lamp", price: 100, quantity: 3 }]);
  expect(cart.totalItems()).toBe(3);

  await cart.setQuantity("product-1", 1);
  expect(cart.lines()[0].quantity).toBe(1);
  await cart.setQuantity("product-1", 0);
  expect(cart.lines()).toEqual([]);
});

it("adds up tax and shipping, which is free from 499", async () => {
  await cart.add(lamp, 4);
  expect(cart.totals()).toEqual({ subtotal: 400, tax: 72, shipping: 49, discount: 0, total: 521 });

  await cart.add(lamp);
  expect(cart.totals()).toMatchObject({ subtotal: 500, shipping: 0, total: 590 });
});

it("shows the server's bag when signed in", async () => {
  auth.setAccessToken(CUSTOMER_TOKEN);
  let cleared = false;
  server.use(
    http.get("*/api/v1/cart", () => HttpResponse.json(serverCart)),
    http.post("*/api/v1/cart/items", async ({ request }) => {
      const { quantity } = (await request.json()) as { quantity: number };
      return HttpResponse.json({ ...serverCart, items: [{ ...serverCart.items[0], quantity: 2 + quantity }] });
    }),
    http.patch("*/api/v1/cart/items/product-1", async ({ request }) => {
      const { quantity } = (await request.json()) as { quantity: number };
      return HttpResponse.json({ ...serverCart, items: [{ ...serverCart.items[0], quantity }] });
    }),
    http.delete("*/api/v1/cart/coupon", () =>
      HttpResponse.json({ ...serverCart, appliedCouponCode: null, appliedDiscountAmount: 0 }),
    ),
    http.delete("*/api/v1/cart/items/product-1", () => HttpResponse.json({ ...serverCart, items: [] })),
    http.delete("*/api/v1/cart", () => {
      cleared = true;
      return HttpResponse.json({ ...serverCart, items: [] });
    }),
  );

  await cart.fetch();
  expect(cart.lines()[0]).toMatchObject({ name: "Lamp", quantity: 2 });
  expect(cart.couponCode()).toBe("SAVE10");
  await cart.add(lamp);
  expect(cart.lines()[0].quantity).toBe(3);
  await cart.setQuantity("product-1", 5);
  expect(cart.lines()[0].quantity).toBe(5);
  await cart.removeCoupon();
  expect(cart.couponCode()).toBeNull();
  await cart.remove("product-1");
  expect(cart.lines()).toEqual([]);

  cart.setPendingAttempt(createPendingAttempt("order-1", "payment-1"));
  await cart.clear();
  expect(cleared).toBe(true);
  expect(cart.pendingAttempt()).toBeNull();
});

it("keeps the bag when the server cannot be read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await cart.add(lamp);
  auth.setAccessToken(CUSTOMER_TOKEN);
  server.use(http.get("*/api/v1/cart", () => HttpResponse.json({ message: "failed" }, { status: 500 })));

  await cart.fetch();

  expect(cart.lines()).toHaveLength(1);
});

it("never saves the payment secret in the browser", () => {
  const attempt = { ...createPendingAttempt(), clientSecret: "secret-only-in-memory" };
  cart.setPendingAttempt(attempt);

  expect(cart.pendingAttempt()).toEqual(attempt);
  expect(localStorage.getItem("ecom-cart-v2")).toContain(attempt.idempotencyKey);
  expect(localStorage.getItem("ecom-cart-v2")).not.toContain("secret-only-in-memory");
});

it("keeps what a guest had in the bag after the sign-in", async () => {
  await cart.add(lamp, 5);
  await cart.add({ id: "product-2", sku: "MUG", name: "Mug", price: 5 } as Product, 3);
  auth.setAccessToken(CUSTOMER_TOKEN);
  const added: unknown[] = [];
  server.use(
    http.get("*/api/v1/cart", () => HttpResponse.json(serverCart)),
    http.post("*/api/v1/cart/items", async ({ request }) => {
      const item = (await request.json()) as object;
      added.push(item);
      return HttpResponse.json({ ...serverCart, items: [...serverCart.items, item] });
    }),
    http.delete("*/api/v1/cart", () => HttpResponse.json({ items: [] })),
  );

  await cart.merge();

  // The lamp was on the server already: its number there counts.
  expect(added).toMatchObject([{ productId: "product-2", quantity: 3, unitPrice: 5 }]);
  expect(cart.lines()).toMatchObject([{ productId: "product-1", quantity: 2 }, { productId: "product-2", quantity: 3 }]);
});
