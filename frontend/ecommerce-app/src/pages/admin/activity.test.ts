import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import type { Activity } from "@/api/activity";
import { auth } from "@/stores/auth";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { AdminActivityPage } from "./activity";

const PATHS = {
  accounts: "*/api/admin/activity",
  products: "*/api/v1/products/admin/activity",
  orders: "*/api/v1/orders/admin/activity",
  payments: "*/api/v1/payments/admin/activity",
  coupons: "*/api/v1/coupons/admin/activity",
};
type Source = keyof typeof PATHS;
let logs: Record<Source, Activity[]>;
let down: Set<Source>;

/** Entry number `n` of a service, that many minutes before noon. */
const entry = (n: number, minutes: number, action: string, more: Partial<Activity> = {}): Activity => ({
  id: String(1000 - n),
  at: new Date(Date.UTC(2026, 11, 29, 12) - minutes * 60_000).toISOString(),
  actorId: "admin-1",
  actor: "boss@x.in",
  action,
  subject: `Thing ${n}`,
  ...more,
});

beforeEach(() => {
  logs = { accounts: [], products: [], orders: [], payments: [], coupons: [] };
  down = new Set();
  auth.setAccessToken(`x.${btoa(JSON.stringify({ sub: "admin-1", roles: ["ROLE_ADMIN"] }))}.x`);
  server.use(
    ...Object.entries(PATHS).map(([source, path]) =>
      http.get(path, ({ request }) => {
        if (down.has(source as Source)) return HttpResponse.json({ message: "Down" }, { status: 400 });
        const before = new URL(request.url).searchParams.get("before");
        const log = logs[source as Source];
        const from = before ? log.findIndex((e) => e.id === before) + 1 : 0;
        return HttpResponse.json(log.slice(from, from + 50));
      }),
    ),
    http.get("*/api/admin/users", () =>
      HttpResponse.json({ data: { content: [{ id: "anna", displayName: "Anna", email: "anna@x.in", roles: ["ROLE_SELLER"] }] } }),
    ),
    http.get("*/api/admin/seller-applications", () => HttpResponse.json({ data: { content: [{ userId: "anna", businessName: "Anna Lamps" }] } })),
  );
});

const openPage = () => open("/", [{ path: "", component: AdminActivityPage }]);
const rows = () => within(screen.getByRole("list", { name: "Entries" })).getAllByRole("listitem");

it("shows the entries of all services, newest first, with who, what and why", async () => {
  logs.accounts = [entry(1, 5, "Account blocked", { subject: "ben@x.in" })];
  logs.products = [entry(1, 1, "Price changed", { subject: "Lamp", details: "₹100.00 → ₹120.00" })];
  logs.orders = [entry(1, 3, "Payout paid", { subject: "anna", details: "₹900.00" })];
  logs.coupons = [entry(1, 9, "Coupon deleted", { actorId: undefined, actor: "Shop" })];
  await openPage();

  expect(await screen.findByText("Price changed")).toBeVisible();
  await waitFor(() => expect(rows()[1]).toHaveTextContent("Anna Lamps"));
  expect(rows().map((row) => /(Price|Payout|Account|Coupon) \w+/.exec(row.textContent)![0])).toEqual([
    "Price changed",
    "Payout paid",
    "Account blocked",
    "Coupon deleted",
  ]);
  expect(rows()[0]).toHaveTextContent("Price changed · Lamp");
  expect(rows()[0]).toHaveTextContent("boss@x.in");
  expect(rows()[0]).toHaveTextContent("₹100.00 → ₹120.00");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("button", { name: "Show older entries" })).toBeNull();
});

it("reads on without a gap or a repeat when one service has far more entries", async () => {
  logs.products = Array.from({ length: 120 }, (_, i) => entry(i, i, `Product ${i}`));
  logs.orders = Array.from({ length: 30 }, (_, i) => entry(i, i * 4 + 0.5, `Order ${i}`));
  const all = [...logs.products, ...logs.orders].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  await openPage();
  for (const count of [50, 100, 150]) {
    if (count > 50) await userEvent.click(await screen.findByRole("button", { name: "Show older entries" }));
    await waitFor(() => expect(rows()).toHaveLength(count));
  }
  rows().forEach((row, i) => expect(row).toHaveTextContent(new RegExp(`${all[i]!.action}(?!\\d)`)));
  expect(screen.queryByRole("button", { name: "Show older entries" })).toBeNull();
});

it("keeps the order of a service whose clock times are not in order", async () => {
  // The first page ends after ten orders and forty products. Just there, 39 has an older time than 40.
  logs.orders = Array.from({ length: 10 }, (_, i) => entry(i, i - 20, `Order ${i}`));
  logs.products = Array.from({ length: 60 }, (_, i) => entry(i, i === 39 ? 42 : i === 40 ? 39.5 : i, `Product ${i}`));
  await openPage();
  await userEvent.click(await screen.findByRole("button", { name: "Show older entries" }));
  await waitFor(() => expect(rows().length).toBeGreaterThan(50));
  const shown = rows().map((row) => /(Order|Product) \d+/.exec(row.textContent)![0]);
  expect(shown).toEqual([...logs.orders, ...logs.products].map((e) => e.action));
});

it("names a service that does not answer and shows the others", async () => {
  down.add("payments");
  logs.orders = [entry(1, 3, "Return refused")];
  await openPage();
  expect(await screen.findByRole("alert")).toHaveTextContent("Entries about payments are missing.");
  expect(rows()).toHaveLength(1);

  down.clear();
  logs.payments = [entry(1, 1, "Refund started")];
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Refund started")).toBeVisible();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("says that nothing loaded when no service answers, and when there is nothing yet", async () => {
  Object.keys(PATHS).forEach((source) => down.add(source as Source));
  await openPage();
  expect(await screen.findByRole("alert", {}, { timeout: 10_000 })).toHaveTextContent("The activity log did not load.");
  down.clear();
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No entries yet.")).toBeVisible();
}, 15_000);
