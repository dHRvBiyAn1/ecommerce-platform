import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Product } from "@/api/types";
import { cart } from "@/stores/cart";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { OrderSuccessPage } from "./order-success";

const routes = [{ path: "order-success/:id", component: OrderSuccessPage }];
const order = { id: "order-1", orderNumber: "ORD-1", status: "PENDING", items: [], paymentId: "payment-1" };

afterEach(() => vi.useRealTimers());

beforeEach(async () => {
  await cart.add({ id: "product-1", sku: "LAMP", name: "Lamp", price: 100 } as Product);
  server.use(http.get("*/api/v1/orders/order-1", () => HttpResponse.json({ data: order })));
});

it("waits for the payment, then empties the bag", async () => {
  cart.setPendingAttempt({ idempotencyKey: "attempt-1", orderId: "order-1", paymentId: "payment-1" });
  let calls = 0;
  server.use(
    http.get("*/api/v1/payments/payment-1", () => {
      calls += 1;
      return HttpResponse.json({ data: { id: "payment-1", status: calls === 1 ? "PENDING" : "COMPLETED" } });
    }),
  );

  await open("/order-success/order-1", routes);

  await screen.findByText("Payment · Pending");
  expect(cart.lines()).toHaveLength(1);
  await screen.findByText("Payment · Completed", {}, { timeout: 3500 });
  expect(cart.lines()).toEqual([]);
  expect(cart.pendingAttempt()).toBeNull();
});

it.each([null, { idempotencyKey: "attempt-2", orderId: "order-2" }])(
  "keeps the bag when the paid order is not the one being checked out (%j)",
  async (attempt) => {
    cart.setPendingAttempt(attempt);
    server.use(
      http.get("*/api/v1/payments/payment-1", () =>
        HttpResponse.json({ data: { id: "payment-1", status: "COMPLETED" } }),
      ),
    );

    await open("/order-success/order-1", routes);

    await screen.findByText("Payment · Completed");
    expect(cart.lines()).toHaveLength(1);
  },
);

it("starts a new order after a failed payment and keeps the bag", async () => {
  cart.setPendingAttempt({ idempotencyKey: "attempt-1", orderId: "order-1", paymentId: "payment-1" });
  server.use(
    http.get("*/api/v1/payments/payment-1", () => HttpResponse.json({ data: { id: "payment-1", status: "FAILED" } })),
  );

  await open("/order-success/order-1", routes);

  await screen.findByRole("heading", { name: "The payment did not go through." });
  expect(cart.pendingAttempt()).toBeNull();
  expect(cart.lines()).toHaveLength(1);
});

it("offers to cancel an order whose payment never came, so the customer can try again", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  cart.setPendingAttempt({ idempotencyKey: "attempt-1", orderId: "order-1", paymentId: "payment-1" });
  let current = order;
  server.use(
    http.get("*/api/v1/orders/order-1", () => HttpResponse.json({ data: current })),
    http.get("*/api/v1/payments/payment-1", () =>
      HttpResponse.json({ data: { id: "payment-1", status: "PENDING" } }),
    ),
    http.post("*/api/v1/orders/order-1/cancel", () => {
      current = { ...order, status: "CANCELLED" };
      return HttpResponse.json({ data: current });
    }),
  );
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  await open("/order-success/order-1", routes);
  await screen.findByText("Payment · Pending");
  expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();

  await vi.advanceTimersByTimeAsync(15_000);
  await user.click(await screen.findByRole("button", { name: "Cancel order" }));
  await user.click(screen.getByRole("button", { name: "Yes, cancel" }));

  expect(await screen.findByRole("link", { name: "Try again" })).toBeInTheDocument();
  expect(cart.pendingAttempt()).toBeNull();
  expect(cart.lines()).toHaveLength(1);
});
