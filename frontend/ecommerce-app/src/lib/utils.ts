import type { Order, Product } from "@/api/types";
/** Format a number as a localized currency string. Defaults to INR. */
export function formatMoney(
  amount: number | string | undefined | null,
  currency = "INR",
  locale = "en-IN",
): string {
  if (amount === null || amount === undefined) return "—";
  const value = typeof amount === "string" ? Number.parseFloat(amount) : amount;
  if (Number.isNaN(value)) return "—";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/** The services send UTC times without saying so. A day without a time stays that day everywhere. */
export function toDate(input: string): Date {
  if (/^\d{4}-\d\d-\d\d$/.test(input)) return new Date(`${input}T00:00`);
  return new Date(/(Z|[+-]\d\d:?\d\d)$/.test(input) ? input : `${input}Z`);
}

/** Format a date or ISO string. */
export function formatDate(input: string | Date | null | undefined): string {
  if (!input) return "—";
  const d = typeof input === "string" ? toDate(input) : input;
  return d.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/** Pretty bytes / count compactor. */
export function compact(n: number): string {
  if (n < 1000) return String(n);
  return new Intl.NumberFormat("en", { notation: "compact" }).format(n);
}

const TILES = [
  ["#F1F2F4", "#DFE1E6"],
  ["#E9F5EE", "#CFE6D9"],
  ["#F6F0E6", "#E8DDC9"],
  ["#EFEBFA", "#DBD2F0"],
  ["#FAECEC", "#EDD5D6"],
  ["#EAF1F9", "#D3E0F0"],
  ["#FBF5DC", "#F0E4B2"],
];

/** Soft background of a product without a photo. The same seed (SKU or id) always gets the same one. */
export function tileFor(seed: string): string {
  let h = 0;
  for (const char of seed) h = (h * 31 + char.charCodeAt(0)) >>> 0;
  return `linear-gradient(${TILES[h % TILES.length].join(", ")})`;
}

/** The colours a product can have. */
export const SWATCHES: Record<string, string> = {
  Beige: "#E3D5BF",
  Black: "#17181C",
  Blue: "#2F4FA8",
  Brown: "#8A5A3B",
  Gold: "#C9A24B",
  Green: "#4F7A5B",
  Grey: "#8E9299",
  Red: "#C8453C",
  White: "#FFFFFF",
};

/** Initials for avatars from a name string. */
export function initials(name?: string | null): string {
  if (!name) return "·";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

/** The message of a failed request, or the given text when there is none. */
export function errorMessage(err: unknown, fallback: string): string {
  return (err instanceof Error && err.message) || fallback;
}

const STATUS_BADGES: Record<string, string> = {
  PENDING: "badge-warning",
  CONFIRMED: "badge-info",
  PROCESSING: "badge-info",
  SHIPPED: "badge-info",
  DELIVERED: "badge-success",
  COMPLETED: "badge-success",
  APPROVED: "badge-success",
  CANCELLED: "badge-destructive",
  FAILED: "badge-destructive",
  REJECTED: "badge-destructive",
};

/** Badge colour for an order, payment or approval status. */
export const statusBadge = (status: string) => STATUS_BADGES[status] ?? "badge-secondary";

/** PARTIALLY_REFUNDED as people write it: Partially refunded. */
export const statusLabel = (status: string) =>
  status.charAt(0) + status.slice(1).toLowerCase().replaceAll("_", " ");

/** False when only the customer can still do something with the order. */
export const canStillChange = ({ status, paymentStatus, items }: Order) =>
  ["PENDING", "CONFIRMED", "PROCESSING", "SHIPPED"].includes(status) ||
  (status === "CANCELLED" && paymentStatus === "COMPLETED") || // the refund is on its way
  items.some((i) => i.returnStatus === "REQUESTED");

/** The higher price a product had before, when it is on sale now. */
export function earlierPrice(product: Product): number | null {
  const before = product.attributes?.compareAtPrice;
  return before && before > product.price ? before : null;
}

/** Today, yesterday, 5 days ago, 3 weeks ago. */
export function ago(input: string | null | undefined): string {
  if (!input) return "—";
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(toDate(input)) - midnight(new Date())) / 86_400_000);
  const words = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const [count, unit] =
    days > -14 ? [days, "day" as const] : days > -60 ? [days / 7, "week" as const] : [days / 30.4, "month" as const];
  const text = words.format(Math.round(count), unit);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Day only: 22 Dec 2026. */
export const formatDay = (input: string | null | undefined) =>
  input ? toDate(input).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "—";
