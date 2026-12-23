import { injectQuery } from "@tanstack/angular-query";
import { listSubscribers } from "@/api/notifications";
import { getCustomerTotals } from "@/api/orders";
import type { CustomerTotals, UserProfile } from "@/api/types";
import { toDate } from "@/lib/utils";

export type Segment = "VIP" | "Repeat" | "New" | "At risk";

export const SEGMENTS: { name: Segment; look: string; meaning: string }[] = [
  { name: "VIP", look: "badge-primary", meaning: "5 orders or more" },
  { name: "Repeat", look: "badge-success", meaning: "2 orders or more" },
  { name: "New", look: "badge-info", meaning: "Joined in the last 30 days" },
  { name: "At risk", look: "badge-destructive", meaning: "Ordered before, but not in the last 90 days" },
];

const daysSince = (date: string) => (Date.now() - toDate(date).getTime()) / 86_400_000;

export function segmentsOf(user: UserProfile, totals?: CustomerTotals): Segment[] {
  const fits: Record<Segment, boolean> = {
    VIP: (totals?.orders ?? 0) >= 5,
    Repeat: (totals?.orders ?? 0) >= 2,
    New: Boolean(user.createdAt) && daysSince(user.createdAt!) <= 30,
    "At risk": Boolean(totals) && daysSince(totals!.lastOrderAt) > 90,
  };
  return SEGMENTS.map((s) => s.name).filter((name) => fits[name]);
}

export const lookOf = (segment: Segment) => SEGMENTS.find((s) => s.name === segment)!.look;

export const placeOf = (user: UserProfile) => {
  const { city, country } = user.shippingAddress ?? {};
  return [city, country].filter(Boolean).join(", ");
};

/** What every customer spent, and who gets the newsletter. For the list and for the page of one customer. */
export const injectTotals = () =>
  injectQuery(() => ({ queryKey: ["admin", "customer-totals"], queryFn: getCustomerTotals }));
export const injectSubscribers = () =>
  injectQuery(() => ({ queryKey: ["admin", "subscribers"], queryFn: listSubscribers }));
