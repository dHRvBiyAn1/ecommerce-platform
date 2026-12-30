import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { auth } from "@/stores/auth";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { AdminOrderPage } from "./order";
import { AdminOrdersPage } from "./orders";
import { AdminReturnsPage } from "./returns";
import { SellerOrdersPage } from "./seller-orders";

const lamp = { productId: "product-1", sku: "LAMP", productName: "Lamp", quantity: 1, unitPrice: 100, totalPrice: 100 };
const asked = { ...lamp, returnStatus: "REQUESTED", returnReason: "Too big", refundAmount: 118 };
const refused = { ...lamp, returnStatus: "REJECTED", returnReason: "Ugly", returnAnswer: "It was worn", refundAmount: 118 };
const order = {
  id: "order-1",
  orderNumber: "ORD-1",
  userId: "admin-1", // even an admin's own order has no customer buttons here
  userEmail: "asha@example.com",
  status: "CONFIRMED",
  paymentStatus: "COMPLETED",
  items: [lamp],
  subtotal: 100,
  taxAmount: 18,
  shippingCost: 49,
  discountAmount: 0,
  totalAmount: 167,
  currency: "INR",
  createdAt: "2026-12-01T10:00:00",
};
const delivered = { ...order, status: "DELIVERED", deliveredAt: new Date().toISOString() };
const button = (name: string) => screen.getByRole("button", { name });
const options = (select: HTMLElement) => within(select).getAllByRole("option").map((o) => o.textContent);

beforeEach(() => auth.setAccessToken(`x.${btoa(JSON.stringify({ sub: "admin-1", roles: ["ROLE_ADMIN"] }))}.x`));

it("offers every later status and asks before an order is delivered", async () => {
  const sent: unknown[] = [];
  const shipped = { ...order, id: "order-2", orderNumber: "ORD-2", status: "SHIPPED" };
  const unpaid = { ...order, id: "order-3", orderNumber: "ORD-3", status: "PENDING" };
  server.use(
    http.get("*/api/v1/orders/admin", () => HttpResponse.json({ data: { content: [order, shipped, unpaid] } })),
    http.put("*/api/v1/orders/admin/order-1/status", async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: order });
    }),
  );
  await open("/orders", [{ path: "orders", component: AdminOrdersPage }]);

  const status = await screen.findByLabelText("Status of ORD-1");
  expect(options(status)).toEqual(["Confirmed", "Processing", "Shipped", "Delivered"]);
  expect(options(screen.getByLabelText("Status of ORD-2"))).toEqual(["Shipped", "Delivered"]);
  expect(screen.queryByLabelText("Status of ORD-3")).toBeNull();

  await userEvent.selectOptions(status, "DELIVERED");
  expect(screen.getByRole("dialog")).toHaveTextContent("7 days to return items start now");
  expect(status).toHaveValue("CONFIRMED");
  await userEvent.click(button("Cancel"));
  expect(sent).toEqual([]);

  // The shop can also deliver itself, without a courier.
  await userEvent.selectOptions(status, "SHIPPED");
  await userEvent.click(button("Mark as shipped"));
  await waitFor(() => expect(sent).toEqual([{ status: "SHIPPED" }]));
  await waitFor(() => expect(status).toBeEnabled());
  await userEvent.selectOptions(status, "DELIVERED");
  await userEvent.click(button("Yes, delivered"));
  await waitFor(() => expect(sent).toEqual([{ status: "SHIPPED" }, { status: "DELIVERED" }]));
});

it("asks for the tracking number, removes spaces and lets an admin correct it", async () => {
  const sent: unknown[] = [];
  let current: object = { ...order, status: "PROCESSING" };
  server.use(
    http.get("*/api/v1/orders/admin/order-1", () => HttpResponse.json({ data: current })),
    http.put("*/api/v1/orders/admin/order-1/status", async ({ request }) => {
      const body = (await request.json()) as object;
      sent.push(body);
      current = { ...current, ...body };
      return HttpResponse.json({ data: current });
    }),
  );
  await open("/orders/order-1", [{ path: "orders/:id", component: AdminOrderPage }]);

  await userEvent.selectOptions(await screen.findByLabelText("Status of ORD-1"), "SHIPPED");
  await userEvent.type(screen.getByLabelText("Courier"), "Blue Dart");
  expect(button("Mark as shipped")).toBeDisabled(); // only one of the two
  await userEvent.type(screen.getByLabelText("Tracking number"), "BD1");
  expect(button("Mark as shipped")).toBeDisabled();
  expect(screen.getByText("4 to 40 letters, digits or dashes")).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Tracking number"), " 234 5678");
  await userEvent.click(button("Mark as shipped"));

  expect(await screen.findByText("Blue Dart · BD12345678")).toBeInTheDocument();
  expect(sent).toEqual([{ status: "SHIPPED", courier: "Blue Dart", trackingNumber: "BD12345678" }]);

  await userEvent.click(button("Change tracking"));
  const number = screen.getByLabelText("Tracking number");
  expect(number).toHaveValue("BD12345678");
  await userEvent.clear(number);
  await userEvent.type(number, "BD87654321");
  await userEvent.click(button("Save"));
  expect(await screen.findByText("Blue Dart · BD87654321")).toBeInTheDocument();
});

it("shows no tracking line for an order without a number", async () => {
  server.use(http.get("*/api/v1/orders/admin/order-1", () => HttpResponse.json({ data: { ...order, status: "SHIPPED" } })));
  await open("/orders/order-1", [{ path: "orders/:id", component: AdminOrderPage }]);

  await userEvent.click(await screen.findByRole("button", { name: "Add tracking" }));
  expect(button("Save")).toBeDisabled();
  expect(document.querySelector("app-order-progress")).not.toHaveTextContent("·");
});

it("marks orders with a return and also finds the answered ones", async () => {
  const content = [
    order,
    { ...delivered, id: "order-2", orderNumber: "ORD-2", items: [asked] },
    { ...delivered, id: "order-3", orderNumber: "ORD-3", items: [refused] },
  ];
  server.use(http.get("*/api/v1/orders/admin", () => HttpResponse.json({ data: { content } })));
  await open("/orders", [{ path: "orders", component: AdminOrdersPage }]);

  await userEvent.click(await screen.findByRole("button", { name: "Returns 2" }));

  expect(screen.getByText("Return asked")).toBeInTheDocument();
  expect(screen.getByText("Return refused")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "#2" })).toHaveAttribute("href", "/admin/orders/order-2");
  expect(screen.queryByRole("link", { name: "#1" })).toBeNull();
});

it("lets an admin refund a return on the order page and shows no customer buttons", async () => {
  const answers: unknown[] = [];
  let current: object = { ...delivered, items: [asked, { ...lamp, productId: "product-2" }] };
  server.use(
    http.get("*/api/v1/orders/admin/order-1", () => HttpResponse.json({ data: current })),
    http.put("*/api/v1/orders/admin/order-1/returns/product-1", async ({ request }) => {
      answers.push(await request.json());
      current = { ...delivered, items: [{ ...asked, returnStatus: "APPROVED" }] };
      return HttpResponse.json({ data: current });
    }),
  );
  await open("/orders/order-1", [{ path: "orders/:id", component: AdminOrderPage }]);

  await userEvent.click(await screen.findByRole("button", { name: "Accept return" }));
  expect(screen.queryByRole("button", { name: "Return item" })).toBeNull();
  expect(screen.queryByText("Write a review")).toBeNull();
  await userEvent.click(button("Yes, refund ₹118"));

  expect(await screen.findByText("₹118 goes back to the customer.")).toBeInTheDocument();
  expect(answers).toEqual([{ approved: true }]);
});

it("cancels the order of a customer at the admin address", async () => {
  let current = order;
  server.use(
    http.get("*/api/v1/orders/admin/order-1", () => HttpResponse.json({ data: current })),
    http.post("*/api/v1/orders/admin/order-1/cancel", () => {
      current = { ...order, status: "CANCELLED" };
      return HttpResponse.json({ data: current });
    }),
  );
  await open("/orders/order-1", [{ path: "orders/:id", component: AdminOrderPage }]);

  await userEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
  await userEvent.click(button("Yes, cancel"));

  expect(await screen.findByText("The money is on its way back to the customer.")).toBeInTheDocument();
});

it("lists open returns first and refuses one with a reason", async () => {
  const answers: unknown[] = [];
  const content = [
    { ...delivered, items: [{ ...refused, productName: "Old lamp" }, { ...asked, productId: "product-2" }, { ...lamp, productId: "product-3" }] },
  ];
  server.use(
    http.get("*/api/v1/orders/admin/returns", () => HttpResponse.json({ data: { content } })),
    http.put("*/api/v1/orders/admin/order-1/returns/product-2", async ({ request }) => {
      answers.push(await request.json());
      return HttpResponse.json({ data: content[0] });
    }),
  );
  await open("/returns", [{ path: "returns", component: AdminReturnsPage }]);

  const refuse = await screen.findByRole("button", { name: "Refuse" });
  const rows = screen.getAllByRole("row").slice(1);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toContainElement(refuse);
  expect(rows[1]).toHaveTextContent("Old lamp");
  await userEvent.click(refuse);
  await userEvent.type(screen.getByLabelText("Reason"), "It is broken");
  await userEvent.click(button("Reject"));

  await waitFor(() => expect(answers).toEqual([{ approved: false, reason: "It is broken" }]));
});

it("shows a seller the own items and the address, and nothing to change", async () => {
  const shippingAddress = { fullName: "Asha Rao", street: "42 Linking Road", city: "Mumbai", zipCode: "400050" };
  const { id, orderNumber, items, currency, createdAt } = order;
  const content = [{ id, orderNumber, status: "SHIPPED", items, currency, createdAt, shippingAddress }];
  server.use(http.get("*/api/v1/orders/seller", () => HttpResponse.json({ data: { content } })));
  await open("/orders", [{ path: "orders", component: SellerOrdersPage }]);

  expect(await screen.findByText("1 × Lamp")).toBeInTheDocument();
  expect(screen.getAllByText("Asha Rao, 42 Linking Road, Mumbai, 400050")).not.toHaveLength(0);
  expect(screen.getAllByText("Shipped")).not.toHaveLength(0);
  expect(screen.queryByRole("combobox")).toBeNull();
});
