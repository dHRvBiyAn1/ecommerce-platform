import type { Order, OrderItem } from "@/api/types";
import { toDate } from "@/lib/utils";

const RETURN_DAYS = 7; // order-service checks it too

export const RETURN_BADGES: Record<NonNullable<OrderItem["returnStatus"]>, { label: string; badge: string }> = {
  REQUESTED: { label: "Return asked", badge: "badge-warning" },
  APPROVED: { label: "Returned", badge: "badge-success" },
  REJECTED: { label: "Return refused", badge: "badge-destructive" },
};

/** How the returns of an order stand. One that waits for an answer counts most, a refused one least. */
export function returnBadge({ items }: Pick<Order, "items">) {
  const status = (["REQUESTED", "APPROVED", "REJECTED"] as const).find((s) => items.some((i) => i.returnStatus === s));
  return status && RETURN_BADGES[status];
}

/** The last moment to ask for a return. Nothing as long as the order is not delivered. */
export function returnUntil({ status, deliveredAt }: Order): Date | undefined {
  if (status !== "DELIVERED" || !deliveredAt) return undefined;
  return new Date(toDate(deliveredAt).getTime() + RETURN_DAYS * 86_400_000);
}
