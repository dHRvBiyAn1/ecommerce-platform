import { expect, it } from "vitest";
import type { Order } from "@/api/types";
import { ago, canStillChange, toDate } from "./utils";

it("reads the times of the services as UTC", () => {
  expect(toDate("2026-12-22T17:28:15.7").toISOString()).toBe("2026-12-22T17:28:15.700Z");
  expect(toDate("2026-12-22T17:28:15+05:30").toISOString()).toBe("2026-12-22T11:58:15.000Z");
  expect(toDate("2026-12-22").getDate()).toBe(22);
});

it("says how long ago something was", () => {
  const before = (days: number) => ago(new Date(Date.now() - days * 86_400_000).toISOString());
  expect([0, 1, 5, 21, 90].map(before)).toEqual(["Today", "Yesterday", "5 days ago", "3 weeks ago", "3 months ago"]);
});

it.each([
  [{ status: "PENDING" }, true],
  [{ status: "SHIPPED" }, true],
  [{ status: "DELIVERED" }, false],
  [{ status: "DELIVERED", items: [{ returnStatus: "REQUESTED" }] }, true], // waits for an answer
  [{ status: "CANCELLED", paymentStatus: "COMPLETED" }, true], // the money is on its way back
  [{ status: "CANCELLED", paymentStatus: "REFUNDED" }, false],
])("knows if an order can still change: %j", (order, expected) => {
  expect(canStillChange({ items: [], ...order } as unknown as Order)).toBe(expected);
});
