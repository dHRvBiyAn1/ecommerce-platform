import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { AdminDiscountsPage, toLocal, toUtc } from "./discounts";

it("sends times in UTC and shows them in local time", () => {
  expect(toUtc(toLocal("2026-12-22T18:30:00"))).toBe("2026-12-22T18:30:00");
  expect(toLocal(new Date(2026, 11, 22, 9, 5).toISOString())).toBe("2026-12-22T09:05");
});

it("adds a discount, but not one over 100%", async () => {
  const sent: Record<string, unknown>[] = [];
  server.use(
    http.get("*/v1/coupons", () => HttpResponse.json({ content: [] })),
    http.post("*/v1/coupons", async ({ request }) => {
      sent.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json(sent[0], { status: 201 });
    }),
  );
  await open("/admin/discounts", [{ path: "admin/discounts", component: AdminDiscountsPage }]);
  await userEvent.click(await screen.findByRole("button", { name: "Add discount" }));

  await userEvent.type(await screen.findByLabelText("Code"), "summer");
  await userEvent.type(screen.getByLabelText("Percent off"), "00");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("100% at most", { exact: false })).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Percent off"), "{Backspace}{Backspace}");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));

  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ code: "SUMMER", discountValue: 10, minOrderAmount: null, perUserLimit: 1, active: true });
});
