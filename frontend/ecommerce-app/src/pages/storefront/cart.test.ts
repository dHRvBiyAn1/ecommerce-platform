import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import type { Product } from "@/api/types";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
import { saved } from "@/stores/saved";
import { CUSTOMER_TOKEN, open } from "@/test/open";
import { server } from "@/test/server";
import { CartPage } from "./cart";

const routes = [{ path: "cart", component: CartPage }];
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => cart.add({ id: "product-1", sku: "LAMP", name: "Lamp", price: 100 } as Product, 2));

it("changes, removes and clears the lines of the bag", async () => {
  await open("/cart", routes);

  await userEvent.click(button("Increment"));
  await userEvent.click(button("Increment"));
  await userEvent.click(button("Decrement"));
  expect(cart.lines()[0].quantity).toBe(3);

  await userEvent.click(button("Remove"));
  expect(screen.getByRole("heading", { name: "Your cart is empty" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Browse products" })).toHaveAttribute("href", "/products");

  await cart.add({ id: "product-2", sku: "MUG", name: "Mug", price: 5 } as Product);
  await waitFor(() => button("Clear cart"));
  await userEvent.click(button("Clear cart"));
  expect(cart.lines()).toEqual([]);
});

it("applies and removes a coupon for a signed-in customer", async () => {
  auth.setAccessToken(CUSTOMER_TOKEN);
  const items = [{ productId: "product-1", sku: "LAMP", productName: "Lamp", unitPrice: 100, quantity: 2 }];
  server.use(
    http.post("*/api/v1/cart/coupon", () =>
      HttpResponse.json({ items, appliedCouponCode: "SAVE10", appliedDiscountAmount: 10 }),
    ),
    http.delete("*/api/v1/cart/coupon", () => HttpResponse.json({ items })),
    http.delete("*/api/v1/cart", () => HttpResponse.json({ items: [] })),
  );
  const { fixture } = await open("/cart", routes);

  await userEvent.type(screen.getByLabelText("Coupon code"), "SAVE10");
  await userEvent.click(button("Apply"));
  await screen.findByText("Discount");
  expect(screen.getByLabelText("Coupon code")).toBeDisabled();

  await userEvent.click(await screen.findByRole("button", { name: "Remove coupon" }));
  await waitFor(() => expect(screen.queryByText("Discount")).toBeNull());
  await fixture.whenStable();
  expect(screen.getByLabelText("Coupon code")).toHaveValue("");
});

it("shows what is missing for free delivery and moves a product to the saved ones", async () => {
  auth.setAccessToken(CUSTOMER_TOKEN);
  server.use(
    http.get("*/api/v1/products/product-1", () => HttpResponse.json({ id: "product-1", name: "Lamp" })),
    http.put("*/api/v1/products/wishlist/product-1", () => new HttpResponse(null, { status: 204 })),
    http.delete("*/api/v1/cart/items/product-1", () => HttpResponse.json({ items: [] })),
    http.delete("*/api/v1/cart", () => HttpResponse.json({ items: [] })),
  );
  await open("/cart", routes);
  expect(screen.getByText("Add ₹299 more for free delivery")).toBeInTheDocument();

  await userEvent.click(button("Save for later"));

  expect(await screen.findByRole("heading", { name: "Your cart is empty" })).toBeInTheDocument();
  expect(saved.has("product-1")).toBe(true);
});
