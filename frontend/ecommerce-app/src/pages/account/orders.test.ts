import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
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

it("lets the customer ask for a return within 7 days and an admin refund it", async () => {
  const sentBack: unknown[] = [];
  const delivered = { ...order, userId: "user-1", status: "DELIVERED", deliveredAt: new Date().toISOString() };
  let current: object = delivered;
  const withReturn = (more: object) => {
    current = { ...delivered, items: [{ ...items[0], refundAmount: 118, ...more }] };
    return HttpResponse.json({ data: current });
  };
  server.use(
    http.get("*/api/v1/orders/order-1", () => HttpResponse.json({ data: current })),
    http.post("*/api/v1/orders/order-1/returns/product-1", async ({ request }) => {
      sentBack.push(await request.json());
      return withReturn({ returnStatus: "REQUESTED", returnReason: "Too big" });
    }),
    http.put("*/api/v1/orders/admin/order-1/returns/product-1", async ({ request }) => {
      sentBack.push(await request.json());
      return withReturn({ returnStatus: "APPROVED" });
    }),
  );
  auth.setAccessToken(CUSTOMER_TOKEN);
  await open("/orders/order-1", [{ path: "orders/:id", component: OrderDetailPage }]);

  await userEvent.click(await screen.findByRole("button", { name: "Return this item" }));
  expect(button("Ask for return")).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Why do you return it?"), "Too big");
  await userEvent.click(button("Ask for return"));
  expect(await screen.findByText(/then send ₹118 back/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Accept return" })).toBeNull();

  auth.setAccessToken(`x.${btoa(JSON.stringify({ sub: "admin-1", roles: ["ROLE_ADMIN"] }))}.x`);
  await userEvent.click(await screen.findByRole("button", { name: "Accept return" }));
  await userEvent.click(button("Yes, refund ₹118"));

  expect(await screen.findByText(/Return accepted/)).toBeInTheDocument();
  expect(sentBack).toEqual([{ reason: "Too big" }, { approved: true }]);
});

it("offers no return when the 7 days are over", async () => {
  const old = { ...order, userId: "user-1", status: "DELIVERED", deliveredAt: "2026-01-01T10:00:00" };
  server.use(http.get("*/api/v1/orders/order-1", () => HttpResponse.json({ data: old })));
  auth.setAccessToken(CUSTOMER_TOKEN);
  await open("/orders/order-1", [{ path: "orders/:id", component: OrderDetailPage }]);

  expect(await screen.findByText("Write a review")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Return this item" })).toBeNull();
});
