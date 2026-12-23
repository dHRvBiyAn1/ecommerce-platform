import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { open } from "@/test/open";
import { server } from "@/test/server";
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

it("asks before it cancels, says that a refund is not automatic and shows the new state", async () => {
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
  expect(screen.getByRole("dialog")).toHaveTextContent("You paid ₹167. The refund is not automatic");
  expect(current.status).toBe("CONFIRMED");
  await userEvent.click(button("Yes, cancel"));

  expect(await screen.findByText(/Your payment was not refunded yet/)).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull());
});
