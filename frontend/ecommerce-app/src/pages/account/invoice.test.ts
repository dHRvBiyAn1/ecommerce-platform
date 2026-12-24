import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { InvoicePage } from "./invoice";

const order = {
  id: "order-1",
  orderNumber: "ORD-1",
  invoiceNumber: "INV-2026-000001",
  status: "CONFIRMED",
  paymentStatus: "COMPLETED",
  items: [{ productId: "product-1", sku: "LAMP", productName: "Lamp", quantity: 2, unitPrice: 100, totalPrice: 200 }],
  subtotal: 200,
  discountAmount: 20,
  taxAmount: 32.4,
  shippingCost: 49,
  totalAmount: 261.4,
  currency: "INR",
  createdAt: "2026-12-01T10:00:00",
  paidAt: "2026-12-01T10:01:00",
};
const show = (data: object) => {
  server.use(http.get("*/api/v1/orders/order-1", () => HttpResponse.json({ data })));
  return open("/invoice/order-1", [{ path: "invoice/:id", component: InvoicePage }]);
};

it("shows the number, the lines and the total of a paid order, and prints", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  await show(order);

  expect(await screen.findByText("INV-2026-000001")).toBeInTheDocument();
  expect(screen.getByRole("row", { name: "Lamp 2 ₹100 ₹200" })).toBeInTheDocument();
  expect(screen.getByRole("row", { name: "Discount -₹20" })).toBeInTheDocument();
  expect(screen.getByRole("row", { name: "Total ₹261.40" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Print or save as PDF" }));
  expect(print).toHaveBeenCalledOnce();
});

it("has no invoice for an order that is not paid", async () => {
  await show({ ...order, invoiceNumber: null, paidAt: null });

  expect(await screen.findByText(/no invoice/)).toBeInTheDocument();
  expect(screen.queryByRole("table")).toBeNull();
});
