import client from "@/api/client";

/** What somebody with rights changed. Each service keeps the entries of its own things. */
export interface Activity {
  id: string;
  at: string;
  /** Empty when the shop did it by itself. */
  actorId?: string;
  actor: string;
  action: string;
  subject: string;
  details?: string;
}

const SOURCES = {
  accounts: "/admin/activity",
  products: "/v1/products/admin/activity",
  orders: "/v1/orders/admin/activity",
  payments: "/v1/payments/admin/activity",
  coupons: "/v1/coupons/admin/activity",
};
type Source = keyof typeof SOURCES;
/** Where to read on in each service: the last entry shown, or null for the start. A service without older entries is left out. */
export type ActivityPosition = Partial<Record<Source, string | null>>;
export const NEWEST: ActivityPosition = { accounts: null, products: null, orders: null, payments: null, coupons: null };

export interface ActivityPage {
  entries: (Activity & { source: Source })[];
  /** Services that did not answer. */
  missing: Source[];
  older?: ActivityPosition;
}

/** How many entries a service sends at most, and how many a page shows. */
const SIZE = 50;

/** Admin: the next entries of all services together, newest first. */
export async function readActivity(from: ActivityPosition): Promise<ActivityPage> {
  const sources = Object.keys(from) as Source[];
  const answers = await Promise.allSettled(
    sources.map((source) => client.get<Activity[]>(SOURCES[source], { params: { before: from[source] ?? undefined } })),
  );
  const failed = answers.filter((answer) => answer.status === "rejected");
  if (failed.length === answers.length) throw failed[0]!.reason;

  const missing: Source[] = [];
  const read = answers.flatMap((answer, i) => {
    const source = sources[i]!;
    if (answer.status === "fulfilled") return [{ source, rest: [...answer.value.data], full: answer.value.data.length === SIZE }];
    missing.push(source);
    return [];
  });

  // Always the newest of the first ones: that keeps the order of each service, so that reading on finds all of its entries.
  const entries: ActivityPage["entries"] = [];
  const older = { ...from };
  while (entries.length < SIZE) {
    const [next] = read.filter(({ rest }) => rest.length).sort((a, b) => Date.parse(b.rest[0]!.at) - Date.parse(a.rest[0]!.at));
    if (!next) break;
    const entry = next.rest.shift()!;
    entries.push({ ...entry, source: next.source });
    older[next.source] = entry.id;
  }
  for (const source of sources) {
    const own = read.find((r) => r.source === source);
    if (!own?.rest.length && !own?.full) delete older[source];
  }
  return { entries, missing, older: Object.keys(older).length ? older : undefined };
}
