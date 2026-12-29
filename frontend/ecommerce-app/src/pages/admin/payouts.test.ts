import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import type { Payout, SellerEarnings } from "@/api/payouts";
import { toast } from "@/components/toaster";
import { auth } from "@/stores/auth";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { AdminPayoutsPage } from "./payouts";
import { SellerPayoutsPage } from "./seller-payouts";

const payout: Payout = {
  id: "p-1",
  sellerId: "anna",
  amount: 1800,
  commission: 200,
  items: 2,
  reference: "UTR-1",
  startedAt: "2026-12-20T09:00:00Z",
  paidAt: "2026-12-20T10:00:00Z",
};
const started: Payout = { id: "p-2", sellerId: "anna", amount: 900, commission: 100, items: 1, startedAt: "2026-12-26T10:00:00Z" };
const user = (id: string, displayName: string, role: string) => ({ id, displayName, email: `${id}@x.in`, roles: [role] });
const accounts = [user("anna", "Anna", "ROLE_SELLER"), user("ben", "Ben", "ROLE_SELLER"), user("admin-1", "Admin", "ROLE_ADMIN")];
let sent: unknown[];
let running: Payout[];
let past: Payout[];
let listed: typeof accounts;

beforeEach(() => {
  sent = [];
  running = [];
  past = [payout];
  listed = accounts;
  server.use(
    http.get("*/api/v1/orders/admin/payouts", () => {
      const sellers = ["anna", "ben", "admin-1", "admin-2", "gone"].map((sellerId) => ({ sellerId, waiting: 0, payable: 900, paid: 0 }));
      return HttpResponse.json({
        data: { sellers: [...sellers, { sellerId: "zoe", waiting: 50, payable: 0, paid: 0 }], open: running, payouts: past },
      });
    }),
    http.post("*/api/v1/orders/admin/payouts", async ({ request }) => {
      sent.push(await request.json());
      running = [started];
      return HttpResponse.json({ data: started }, { status: 201 });
    }),
    http.put("*/api/v1/orders/admin/payouts/p-2", async ({ request }) => {
      sent.push(await request.json());
      running = [];
      return HttpResponse.json({ data: { ...started, reference: "UTR-2", paidAt: started.startedAt } });
    }),
    http.delete("*/api/v1/orders/admin/payouts/p-2", () => {
      sent.push("cancelled");
      running = [];
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/admin/users", () => HttpResponse.json({ data: { content: listed } })),
    // Accounts that are not in the first page of the list.
    http.get("*/api/admin/users/:id", ({ params }) => {
      const known = [...accounts, user("admin-2", "Second admin", "ROLE_ADMIN"), user("zoe", "Zoe", "ROLE_SELLER")].find((u) => u.id === params["id"]);
      return known ? HttpResponse.json({ data: known }) : HttpResponse.json({ message: "Not found" }, { status: 404 });
    }),
    http.get("*/api/admin/seller-applications", () =>
      HttpResponse.json({ data: { content: [{ userId: "anna", businessName: "Anna Lamps", bankAccountLast4: "4321" }] } }),
    ),
  );
});

function openAdmin() {
  auth.setAccessToken(`x.${btoa(JSON.stringify({ sub: "admin-1", roles: ["ROLE_ADMIN"] }))}.x`);
  return open("/", [{ path: "", component: AdminPayoutsPage }]);
}

function openSeller(earned: SellerEarnings) {
  auth.setAccessToken(`x.${btoa(JSON.stringify({ sub: "anna", roles: ["ROLE_SELLER"] }))}.x`);
  server.use(http.get("*/api/v1/orders/seller/payouts", () => HttpResponse.json({ data: earned })));
  return open("/", [{ path: "", component: SellerPayoutsPage }]);
}

it("lists what each seller gets, by name, and not the shop itself", async () => {
  await openAdmin();
  expect(await screen.findByRole("row", { name: /Anna Lamps/ })).toHaveTextContent("₹900");
  expect(screen.getByRole("row", { name: /Ben/ })).toBeVisible();
  expect(screen.queryByRole("row", { name: /admin|own product/i })).toBeNull();
  // Zoe has nothing to pay yet. Nobody knows who "gone" is, so nobody can pay them.
  expect(within(screen.getByRole("row", { name: /Zoe/ })).queryByRole("button")).toBeNull();
  expect(within(screen.getByRole("row", { name: /gone/ })).queryByRole("button")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: /^Past payouts/ }));
  expect(screen.getByRole("row", { name: /Anna Lamps.*UTR-1/ })).toHaveTextContent("₹1,800");
});

it("finds an admin and a seller who are not in the first page of accounts", async () => {
  listed = [];
  await openAdmin();
  expect(await screen.findByRole("row", { name: /Ben/ })).toBeVisible();
  expect(screen.queryByRole("row", { name: /admin|own product/i })).toBeNull();
});

it("shows no amounts when it cannot know who the sellers are", async () => {
  server.use(http.get("*/api/admin/users", () => HttpResponse.json({ message: "Down" }, { status: 400 })));
  await openAdmin();
  expect(await screen.findByRole("alert", {}, { timeout: 15_000 })).toHaveTextContent("The payouts did not load.");
  expect(screen.queryByRole("table")).toBeNull();
}, 20_000);

it("reserves the amount first and then saves the bank reference", async () => {
  await openAdmin();
  await userEvent.click(await screen.findByRole("button", { name: "Start payout to Anna Lamps" }));
  const box = await screen.findByRole("dialog");
  expect(sent).toEqual([{ sellerId: "anna" }]);
  expect(box).toHaveTextContent("₹900");
  expect(box).toHaveTextContent("ends in 4321");
  const dialog = within(box);
  expect(dialog.getByRole("button", { name: "Save payout" })).toBeDisabled();

  await userEvent.type(dialog.getByLabelText("Bank reference"), " UTR-2 ");
  await userEvent.click(dialog.getByRole("button", { name: "Save payout" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(sent.slice(1)).toEqual([{ reference: "UTR-2" }]);
  expect(await screen.findByRole("button", { name: "Start payout to Anna Lamps" })).toBeVisible();
});

it("finds an open payout again after a reload, to finish or to cancel", async () => {
  running = [started];
  await openAdmin();
  await userEvent.click(await screen.findByRole("button", { name: "Finish payout to Anna Lamps" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("₹900");
  await userEvent.click(screen.getByRole("button", { name: "Cancel payout" }));

  await waitFor(() => expect(sent).toEqual(["cancelled"]));
  expect(await screen.findByRole("button", { name: "Start payout to Anna Lamps" })).toBeVisible();
});

it("loads again when another admin was faster", async () => {
  const error = vi.spyOn(toast, "error");
  server.use(
    http.post("*/api/v1/orders/admin/payouts", () => {
      running = [started];
      return HttpResponse.json({ code: "PAYOUT_CHANGED", message: "A payout is already open." }, { status: 409 });
    }),
  );
  await openAdmin();
  await userEvent.click(await screen.findByRole("button", { name: "Start payout to Anna Lamps" }));

  expect(await screen.findByRole("button", { name: "Finish payout to Anna Lamps" })).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(error).toHaveBeenCalledWith("A payout is already open.");
});

it("shows a seller their own money and payouts", async () => {
  await openSeller({ waiting: 450, payable: 900, paid: 1800, payouts: [payout] });
  expect(await screen.findByText("Waiting")).toBeVisible();
  for (const amount of ["₹450", "₹900"]) expect(screen.getByText(amount)).toBeVisible();
  expect(screen.getByRole("row", { name: /UTR-1/ })).toHaveTextContent("₹1,800");
});
