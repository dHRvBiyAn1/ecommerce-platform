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

const UNTIL = "2026-12-26T10:00:00Z";
const payout: Payout = {
  id: "p-1",
  sellerId: "anna",
  amount: 1800,
  commission: 200,
  items: 2,
  reference: "UTR-1",
  paidAt: "2026-12-20T10:00:00Z",
};
const user = (id: string, displayName: string, role: string) => ({ id, displayName, email: `${id}@x.in`, roles: [role] });
let sent: unknown[];
let timesLoaded: number;

beforeEach(() => {
  sent = [];
  timesLoaded = 0;
  server.use(
    http.get("*/api/v1/orders/admin/payouts", () => {
      timesLoaded++;
      const balance = { waiting: 0, payable: 900, paid: 1800 };
      const sellers = ["anna", "ben", "admin-1"].map((sellerId) => ({ sellerId, ...balance }));
      return HttpResponse.json({
        data: { until: UNTIL, sellers: [...sellers, { sellerId: "gone", waiting: 50, payable: 0, paid: 0 }], payouts: [payout] },
      });
    }),
    http.post("*/api/v1/orders/admin/payouts", async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: payout }, { status: 201 });
    }),
    http.get("*/api/admin/users", () =>
      HttpResponse.json({
        data: {
          content: [user("anna", "Anna", "ROLE_SELLER"), user("ben", "Ben", "ROLE_SELLER"), user("admin-1", "Admin", "ROLE_ADMIN")],
        },
      }),
    ),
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
  expect(screen.queryByRole("row", { name: /Admin|own product/ })).toBeNull();
  // Nothing to pay yet, and an account that is not in the list shows its id.
  expect(within(screen.getByRole("row", { name: /gone/ })).queryByRole("button")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: /^Past payouts/ }));
  expect(screen.getByRole("row", { name: /Anna Lamps.*UTR-1/ })).toHaveTextContent("₹1,800");
});

it("records a transfer with the amount and time that were on the screen", async () => {
  await openAdmin();
  await userEvent.click(await screen.findByRole("button", { name: "Record payout to Anna Lamps" }));
  const dialog = within(screen.getByRole("dialog"));
  expect(screen.getByRole("dialog")).toHaveTextContent("₹900");
  expect(screen.getByRole("dialog")).toHaveTextContent("ends in 4321");
  expect(dialog.getByRole("button", { name: "Save payout" })).toBeDisabled();

  await userEvent.type(dialog.getByLabelText("Bank reference"), " UTR-1 ");
  await userEvent.click(dialog.getByRole("button", { name: "Save payout" }));
  await waitFor(() => expect(sent).toEqual([{ sellerId: "anna", until: UNTIL, amount: 900, reference: "UTR-1" }]));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(timesLoaded).toBe(2);
});

it("keeps the amount in an open dialog and loads again when the server refuses it", async () => {
  const error = vi.spyOn(toast, "error");
  server.use(
    http.post("*/api/v1/orders/admin/payouts", () =>
      HttpResponse.json({ code: "PAYOUT_CHANGED", message: "The amount has changed. Nothing was saved." }, { status: 409 }),
    ),
  );
  await openAdmin();
  await userEvent.click(await screen.findByRole("button", { name: "Record payout to Anna Lamps" }));
  await userEvent.type(screen.getByLabelText("Bank reference"), "UTR-1");
  server.use(
    http.get("*/api/v1/orders/admin/payouts", () => {
      timesLoaded++;
      return HttpResponse.json({ data: { until: UNTIL, sellers: [{ sellerId: "anna", waiting: 0, payable: 700, paid: 0 }], payouts: [] } });
    }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Save payout" }));

  await waitFor(() => expect(screen.getByRole("row", { name: /Anna Lamps/, hidden: true })).toHaveTextContent("₹700"));
  expect(timesLoaded).toBe(2);
  expect(screen.getByRole("dialog")).toHaveTextContent("₹900");
  expect(error).toHaveBeenCalledWith(expect.stringContaining("Nothing was saved"));
});

it("shows a seller their own money and payouts", async () => {
  await openSeller({ waiting: 450, payable: 900, paid: 1800, payouts: [payout] });
  expect(await screen.findByText("Waiting")).toBeVisible();
  for (const amount of ["₹450", "₹900"]) expect(screen.getByText(amount)).toBeVisible();
  expect(screen.getByRole("row", { name: /UTR-1/ })).toHaveTextContent("₹1,800");
});
