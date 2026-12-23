import { loadStripe } from "@stripe/stripe-js";
import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Product, UserProfile } from "@/api/types";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
import { open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { CheckoutPage } from "./checkout";

vi.mock("@stripe/stripe-js", () => ({ loadStripe: vi.fn() }));

const routes = [
  { path: "checkout", component: CheckoutPage },
  textPage("order-success/:id", "order page"),
];
const order = { id: "order-1", orderNumber: "ORD-1", totalAmount: 167, currency: "INR" };

const card = {
  on: vi.fn((event: string, handler: () => void) => event === "ready" && queueMicrotask(handler)),
  mount: vi.fn(),
  destroy: vi.fn(),
};
const confirmCardPayment = vi.fn();
let keys: (string | null)[];

beforeEach(async () => {
  vi.stubEnv("VITE_STRIPE_PUBLISHABLE_KEY", "pk_test_checkout");
  vi.mocked(loadStripe).mockResolvedValue({
    elements: () => ({ create: () => card }),
    confirmCardPayment,
  } as never);
  await cart.add({ id: "product-1", sku: "LAMP", name: "Lamp", price: 100 } as Product);
  keys = [];
  server.use(
    http.post("*/api/v1/orders", ({ request }) => {
      keys.push(request.headers.get("X-Idempotency-Key"));
      return HttpResponse.json({ data: order });
    }),
    http.post("*/api/v1/payments", ({ request }) => {
      keys.push(request.headers.get("X-Idempotency-Key"));
      // The server gives the secret only once.
      return HttpResponse.json({
        data: { payment: { id: "payment-1" }, clientSecret: keys.length === 2 ? "pi_secret" : null },
      });
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("tries a declined card again as the same order and payment", async () => {
  confirmCardPayment
    .mockResolvedValueOnce({ error: { message: "Card declined" } })
    .mockResolvedValueOnce({ paymentIntent: { status: "succeeded" } });
  await open("/checkout", routes);
  const placeOrder = screen.getByRole("button", { name: "Place order" });
  await waitFor(() => expect(placeOrder).toBeEnabled());

  await userEvent.click(placeOrder);
  expect(keys).toEqual([]);
  expect(screen.getByLabelText("Full name")).toBeInvalid();

  await userEvent.type(screen.getByLabelText("Full name"), "Ada Lovelace");
  await userEvent.type(screen.getByLabelText("Phone"), "1234567890");
  await userEvent.type(screen.getByLabelText("Street"), "1 Analytical Engine Way");
  await userEvent.type(screen.getByLabelText("City"), "London");
  await userEvent.type(screen.getByLabelText("State"), "London");
  await userEvent.type(screen.getByLabelText("ZIP / postal code"), "SW1A");
  await userEvent.click(placeOrder);
  await waitFor(() => expect(confirmCardPayment).toHaveBeenCalledOnce());
  expect(localStorage.getItem("ecom-cart-v2")).not.toContain("pi_secret");
  expect(cart.lines()).toHaveLength(1);

  await userEvent.click(await screen.findByRole("button", { name: "Place order" }));

  expect(await screen.findByText("order page")).toBeInTheDocument();
  expect(confirmCardPayment).toHaveBeenLastCalledWith("pi_secret", { payment_method: { card } });
  expect(keys).toHaveLength(4);
  expect(new Set(keys).size).toBe(1);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(card.destroy).toHaveBeenCalledOnce();
});

it("starts a new order when the cart changed after a declined card", async () => {
  const home = { fullName: "Ada", phone: "1234567890", street: "1 Way", city: "Pune", state: "MH", zipCode: "411001", country: "IN" };
  auth.setUser({ displayName: "Ada", shippingAddress: home } as UserProfile);
  confirmCardPayment.mockResolvedValue({ error: { message: "Card declined" } });
  await open("/checkout", routes);
  const placeOrder = screen.getByRole("button", { name: "Place order" });
  await waitFor(() => expect(placeOrder).toBeEnabled());
  await userEvent.click(placeOrder);
  await waitFor(() => expect(confirmCardPayment).toHaveBeenCalledOnce());

  await cart.add({ id: "product-2", sku: "VASE", name: "Vase", price: 50 } as Product);
  await userEvent.click(await screen.findByRole("button", { name: "Place order" }));

  await waitFor(() => expect(keys).toHaveLength(4));
  expect(keys[2]).not.toBe(keys[0]);
});

it("starts a new order when the old one was cancelled because nobody paid it", async () => {
  const home = { fullName: "Ada", phone: "1234567890", street: "1 Way", city: "Pune", state: "MH", zipCode: "411001", country: "IN" };
  auth.setUser({ displayName: "Ada", shippingAddress: home } as UserProfile);
  confirmCardPayment.mockResolvedValue({ paymentIntent: { status: "succeeded" } });
  server.use(
    http.post("*/api/v1/orders", ({ request }) => {
      keys.push(request.headers.get("X-Idempotency-Key"));
      return HttpResponse.json({ data: keys.length === 1 ? { ...order, status: "CANCELLED" } : { ...order, id: "order-2" } });
    }),
    http.post("*/api/v1/payments", async ({ request }) => {
      keys.push(request.headers.get("X-Idempotency-Key"));
      expect(await request.json()).toMatchObject({ orderId: "order-2" });
      return HttpResponse.json({ data: { payment: { id: "payment-2" }, clientSecret: "pi_new" } });
    }),
  );
  await open("/checkout", routes);
  const placeOrder = screen.getByRole("button", { name: "Place order" });
  await waitFor(() => expect(placeOrder).toBeEnabled());

  await userEvent.click(placeOrder);

  await screen.findByText("order page");
  expect(keys).toEqual([keys[0], keys[1], keys[1]]);
  expect(keys[1]).not.toBe(keys[0]);
  expect(confirmCardPayment).toHaveBeenCalledWith("pi_new", expect.anything());
});

it("follows up a payment from before a reload instead of paying again", async () => {
  cart.setPendingAttempt({ idempotencyKey: "attempt-1", orderId: "order-1", paymentId: "payment-1" });

  await open("/checkout", routes);

  expect(await screen.findByText("order page")).toBeInTheDocument();
  expect(keys).toEqual([]);
});

it("fills in the saved address and bills the saved billing address", async () => {
  const home = { fullName: "Ada", phone: "1234567890", street: "1 Way", city: "Pune", state: "MH", zipCode: "411001", country: "IN" };
  const office = { ...home, street: "2 Office Road" };
  auth.setUser({ displayName: "Ada", shippingAddress: home, billingAddress: office } as UserProfile);
  let sent: unknown;
  server.use(
    http.post("*/api/v1/orders", async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ data: order });
    }),
  );
  confirmCardPayment.mockResolvedValue({ error: { message: "Card declined" } });
  await open("/checkout", routes);
  const placeOrder = screen.getByRole("button", { name: "Place order" });
  await waitFor(() => expect(placeOrder).toBeEnabled());

  await userEvent.click(placeOrder);

  await waitFor(() => expect(sent).toMatchObject({ shippingAddress: home, billingAddress: office }));
});
