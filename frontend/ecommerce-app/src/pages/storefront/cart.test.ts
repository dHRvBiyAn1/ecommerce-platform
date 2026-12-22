import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import type { Product } from "@/api/types";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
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
  expect(screen.getByRole("heading", { name: "Your bag is empty" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Browse products" })).toHaveAttribute("href", "/products");

  await cart.add({ id: "product-2", sku: "MUG", name: "Mug", price: 5 } as Product);
  await waitFor(() => button("Clear bag"));
  await userEvent.click(button("Clear bag"));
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

  await waitFor(() => expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(2));
  await userEvent.click(screen.getAllByRole("button", { name: "Remove" })[1]);
  await waitFor(() => expect(screen.queryByText("Discount")).toBeNull());
  await fixture.whenStable();
  expect(screen.getByLabelText("Coupon code")).toHaveValue("");
});
