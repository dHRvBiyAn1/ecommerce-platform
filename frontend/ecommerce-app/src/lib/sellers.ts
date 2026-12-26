import { computed } from "@angular/core";
import { injectQuery } from "@tanstack/angular-query";
import { getAdminUser, listAdminUsers } from "@/api/admin";
import { ApiError } from "@/api/client";
import { listSellerApplications } from "@/api/seller";
import { auth } from "@/stores/auth";

/** The seller of what the shop itself sells. */
export const OWN = "Étoile (own product)";

/**
 * Who the sellers are. Only admins may read this, for others it stays empty.
 * The accounts in `needed` are looked up one by one when they are not in the list.
 */
// shortcut: the first 200 accounts and approved shops, as on their own pages; page when there are more
export function injectSellers(needed: () => string[] = () => []) {
  const users = injectQuery(() => ({
    queryKey: ["admin", "users"],
    queryFn: () => listAdminUsers(0, 200),
    enabled: auth.isAdmin(),
  }));
  const applications = injectQuery(() => ({
    queryKey: ["admin", "seller-applications", "APPROVED"],
    queryFn: () => listSellerApplications("APPROVED", 0, 200),
    enabled: auth.isAdmin(),
  }));
  const missing = computed(() => {
    const listed = users.data()?.content;
    return listed ? needed().filter((id) => !listed.some((u) => u.id === id)) : [];
  });
  const others = injectQuery(() => ({
    queryKey: ["admin", "users", "by-id", missing()],
    queryFn: async () => (await Promise.all(missing().map(findUser))).filter((u) => u !== null),
    enabled: missing().length > 0,
  }));

  const accounts = computed(() => [...(users.data()?.content ?? []), ...(others.data() ?? [])]);
  const shops = computed(() => applications.data()?.content ?? []);
  const admins = computed(() => new Set(accounts().filter((u) => u.roles.includes("ROLE_ADMIN")).map((u) => u.id)));
  const names = computed(() => {
    const names = new Map(shops().map((s) => [s.userId, s.businessName]));
    for (const u of accounts()) {
      if (admins().has(u.id)) names.set(u.id, OWN);
      else if (!names.has(u.id)) names.set(u.id, u.displayName || u.email);
    }
    return names;
  });
  const all = [users, applications, others];
  return {
    names,
    admins,
    shops,
    loading: computed(() => all.some((query) => query.isLoading())),
    failed: computed(() => all.some((query) => query.isError())),
    reload: () => all.filter((query) => query.isError()).forEach((query) => void query.refetch()),
  };
}

/** Null when the account was deleted. */
const findUser = (id: string) =>
  getAdminUser(id).catch((err: unknown) => {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  });
