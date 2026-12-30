import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, expect, it, vi } from "vitest";
import { CUSTOMER_TOKEN, open } from "@/test/open";
import { server } from "@/test/server";
import { auth } from "@/stores/auth";
import { OrderDetailPage } from "./order-detail";
import { OrdersPage } from "./orders";

const items = [{ productId: "product-1", sku: "LAMP", productName: "Lamp", quantity: 1, unitPrice: 100, totalPrice: 100 }];
const order = {
  id: "order-1",
  orderNumber: "ORD-1",
  status: "CONFIRMED",
  paymentStatus: "COMPLETED",
  items,
  subtotal: 100,
  taxAmount: 18,
  shippingCost: 49,
  discountAmount: 0,
  totalAmount: 167,
  currency: "INR",
  createdAt: "2026-12-01T10:00:00",
};
const button = (name: string) => screen.getByRole("button", { name });

afterEach(() => vi.useRealTimers());

it("filters the orders and offers to cancel only those that were not sent", async () => {
  const sent = { ...order, id: "order-2", orderNumber: "ORD-2", status: "SHIPPED" };
  const done = { ...order, id: "order-3", orderNumber: "ORD-3", status: "DELIVERED" };
  server.use(http.get("*/api/v1/orders", () => HttpResponse.json({ data: { content: [order, sent, done] } })));
  await open("/orders", [{ path: "orders", component: OrdersPage }]);
  await screen.findByText("ORD-1");

  expect(screen.getAllByRole("button", { name: "Cancel order" })).toHaveLength(1);
  await userEvent.click(button("Delivered 1"));

  expect(screen.getByText("ORD-3")).toBeInTheDocument();
  expect(screen.queryByText("ORD-1")).toBeNull();
});

it("asks before it cancels, promises the refund and shows the new state", async () => {
  let current = order;
  server.use(
    http.get("*/api/v1/orders/order-1", () => HttpResponse.json({ data: current })),
    http.post("*/api/v1/orders/order-1/cancel", () => {
      current = { ...order, status: "CANCELLED" };
      return HttpResponse.json({ data: current });
    }),
  );
  await open("/orders/order-1", [{ path: "orders/:id", component: OrderDetailPage }]);

  await userEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("You get back the ₹167 you paid");
  expect(current.status).toBe("CONFIRMED");
  await userEvent.click(button("Yes, cancel"));

  expect(await screen.findByText(/We are sending your money back/)).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull());
});

it("lets the customer ask for a return within 7 days and shows how it stands", async () => {
  const sentBack: unknown[] = [];
  const delivered = { ...order, userId: "user-1", status: "DELIVERED", deliveredAt: new Date().toISOString() };
  let current: object = delivered;
  server.use(
    http.get("*/api/v1/orders/order-1", () => HttpResponse.json({ data: current })),
    http.post("*/api/v1/orders/order-1/returns/product-1", async ({ request }) => {
      sentBack.push(await request.json());
      const asked = { ...items[0], refundAmount: 118, returnStatus: "REQUESTED", returnReason: "Too big" };
      current = { ...delivered, items: [asked] };
      return HttpResponse.json({ data: current });
    }),
  );
  auth.setAccessToken(CUSTOMER_TOKEN);
  await open("/orders/order-1", [{ path: "orders/:id", component: OrderDetailPage }]);

  await userEvent.click(await screen.findByRole("button", { name: "Return item" }));
  expect(screen.getByText(/You can return it until/)).toBeInTheDocument();
  expect(button("Ask for return")).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Why do you return it?"), "Too big");
  await userEvent.click(button("Ask for return"));

  expect(await screen.findByText("We check it first. Then we send ₹118 back to you.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Return item" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Accept return" })).toBeNull();
  expect(sentBack).toEqual([{ reason: "Too big" }]);
});

it.each([
  [{ returnStatus: "APPROVED", refundAmount: 118 }, /We are sending ₹118 back/],
  [{ returnStatus: "REJECTED", returnAnswer: "It was worn" }, "It was worn"],
  [{}, "The 7 return days ended on 8 Jan 2026."],
])("explains why %j cannot be returned", async (item, text) => {
  const old = { ...order, items: [{ ...items[0], ...item }], userId: "user-1", status: "DELIVERED", deliveredAt: "2026-01-01T10:00:00" };
  server.use(http.get("*/api/v1/orders/order-1", () => HttpResponse.json({ data: old })));
  auth.setAccessToken(CUSTOMER_TOKEN);
  await open("/orders/order-1", [{ path: "orders/:id", component: OrderDetailPage }]);

  expect(await screen.findByText(text)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Write a review" })).toHaveAttribute("href", "/products/product-1");
  expect(screen.queryByRole("button", { name: "Return item" })).toBeNull();
});

it("shows news without a reload, survives failed tries and then stops asking", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const shipped = { ...order, status: "SHIPPED", courier: "Blue Dart", trackingNumber: "BD12345678" };
  let answer = () => HttpResponse.json<object>({ data: { ...order, status: "PROCESSING" } });
  let calls = 0;
  server.use(
    http.get("*/api/v1/orders/order-1", () => {
      calls += 1;
      return answer();
    }),
  );
  await open("/orders/order-1", [{ path: "orders/:id", component: OrderDetailPage }]);
  const status = await screen.findByRole("status", { name: "Order status" });
  expect(status).toHaveTextContent("Processing");

  answer = () => HttpResponse.json({}, { status: 500 });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(calls).toBeGreaterThan(1);
  expect(status).toHaveTextContent("Processing"); // still on screen

  answer = () => HttpResponse.json({ data: shipped });
  await vi.advanceTimersByTimeAsync(20_000);
  expect(await screen.findByText("Blue Dart · BD12345678")).toBeInTheDocument();

  answer = () => HttpResponse.json({ data: { ...shipped, status: "DELIVERED" } });
  await vi.advanceTimersByTimeAsync(10_000);
  await waitFor(() => expect(status).toHaveTextContent("Delivered"));
  const last = calls;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(calls).toBe(last);
});
