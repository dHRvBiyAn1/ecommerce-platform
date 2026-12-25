import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { AdminCustomerPage } from "./customer";
import { AdminUsersPage } from "./users";

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19);
const user = (id: string, name: string, joined: number) => ({
  id,
  email: `${id}@example.test`,
  displayName: name,
  active: true,
  createdAt: daysAgo(joined),
  roles: ["ROLE_CUSTOMER"],
  permissions: [],
});
const users = [user("ada", "Ada", 400), user("bob", "Bob", 5), user("cy", "Cy", 200)];
const totals = [
  { userId: "ada", orders: 6, spent: 9000, lastOrderAt: daysAgo(2) },
  { userId: "cy", orders: 1, spent: 1000, lastOrderAt: daysAgo(120) },
];
const data = (value: unknown) => () => HttpResponse.json({ data: value });
const routes = [
  { path: "admin/users", component: AdminUsersPage },
  { path: "admin/users/:id", component: AdminCustomerPage },
];

function serve() {
  server.use(
    http.get("*/admin/users", data({ content: users, totalElements: 3 })),
    http.get("*/admin/users/ada", data(users[0])),
    http.get("*/v1/orders/admin/customers", data(totals)),
    http.get("*/v1/notifications/newsletter", () =>
      HttpResponse.json([{ email: "ada@example.test", subscribedAt: daysAgo(9) }]),
    ),
  );
}

it("puts customers into segments and adds up what they spent", async () => {
  serve();
  await open("/admin/users", routes);

  const row = (await screen.findByText("ada@example.test")).closest("tr")!;
  expect(await within(row).findByText("VIP")).toBeInTheDocument();
  expect(within(row).getByText("Repeat")).toBeInTheDocument();
  expect(within(row).getByText("Subscribed")).toBeInTheDocument();
  expect(screen.getByText("50%")).toBeVisible();
  expect(screen.getByText("₹5,000")).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "At risk 1" }));
  expect(screen.getByText("Cy")).toBeInTheDocument();
  expect(screen.queryByText("Ada")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "New 1" }));
  await userEvent.click(screen.getByRole("checkbox", { name: /Select Bob/ }));
  expect(screen.getByRole("link", { name: "Email" })).toHaveAttribute("href", "mailto:?bcc=bob%40example.test");
});

it("shows one customer and keeps notes", async () => {
  serve();
  const notes: { id: string; authorName: string; text: string; createdAt: string }[] = [];
  const order = {
    id: "o-1",
    orderNumber: "ORD-1",
    status: "SHIPPED",
    items: [{ productId: "p", productName: "Desk", sku: "D", quantity: 2 }],
    totalAmount: 1500,
    currency: "INR",
    paymentStatus: "COMPLETED",
    createdAt: daysAgo(2),
  };
  let asked = "";
  server.use(
    http.get("*/v1/orders/admin", ({ request }) => {
      asked = new URL(request.url).searchParams.get("userId")!;
      return HttpResponse.json({ data: { content: [order], totalElements: 1 } });
    }),
    http.get("*/v1/products/admin/reviews", () => HttpResponse.json({ total: 0, content: [] })),
    http.get("*/v1/products/admin/wishlists/ada", () => HttpResponse.json([])),
    http.get("*/admin/users/ada/sessions", () => HttpResponse.json([])),
    http.get("*/admin/users/ada/notes", () => HttpResponse.json(notes)),
    http.post("*/admin/users/ada/notes", async ({ request }) => {
      const { text } = (await request.json()) as { text: string };
      notes.push({ id: "n-1", authorName: "Tess", text, createdAt: daysAgo(0) });
      return HttpResponse.json(notes[0], { status: 201 });
    }),
    http.delete("*/admin/users/ada/notes/n-1", () => {
      notes.pop();
      return new HttpResponse(null, { status: 204 });
    }),
  );
  await open("/admin/users/ada", routes);

  const orders = await screen.findByRole("region", { name: "Orders" });
  expect(await within(orders).findByText("Desk ×2")).toBeInTheDocument();
  expect(asked).toBe("ada");
  expect(await screen.findByText("Placed order #1 · ₹1,500")).toBeVisible();
  await userEvent.click(within(orders).getByRole("button", { name: "Cancelled 0" }));
  expect(within(orders).queryByText("Desk ×2")).toBeNull();
  expect(await screen.findByRole("switch", { name: /Newsletter/ })).toBeChecked();

  await userEvent.type(screen.getByRole("textbox", { name: "Add a note" }), "Call first");
  await userEvent.click(within(screen.getByRole("region", { name: "Notes" })).getByRole("button", { name: "Add note" }));
  expect(await screen.findByText("Call first")).toBeVisible();
  expect(screen.getByRole("textbox", { name: "Add a note" })).toHaveValue("");

  await userEvent.click(screen.getByRole("button", { name: "Delete note: Call first" }));
  const question = await screen.findByRole("dialog", { name: "Delete this note?" });
  expect(notes).toHaveLength(1);
  await userEvent.click(within(question).getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByText("Call first")).toBeNull());
  expect(notes).toHaveLength(0);
});
