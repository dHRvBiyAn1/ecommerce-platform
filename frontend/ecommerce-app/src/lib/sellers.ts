import { computed } from "@angular/core";
import { injectQuery } from "@tanstack/angular-query";
import { listAdminUsers } from "@/api/admin";
import { listSellerApplications } from "@/api/seller";
import { auth } from "@/stores/auth";

/** The seller of what the shop itself sells. */
export const OWN = "Étoile (own product)";

/** Who the sellers are. Only admins may read this, for others it stays empty. */
// shortcut: the first 200 accounts and approved shops, as on their own pages; page when there are more
export function injectSellers() {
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
  const shops = computed(() => applications.data()?.content ?? []);
  const admins = computed(
    () => new Set(users.data()?.content.filter((u) => u.roles.includes("ROLE_ADMIN")).map((u) => u.id)),
  );
  const names = computed(() => {
    const names = new Map(shops().map((s) => [s.userId, s.businessName]));
    for (const u of users.data()?.content ?? []) {
      if (admins().has(u.id)) names.set(u.id, OWN);
      else if (!names.has(u.id)) names.set(u.id, u.displayName || u.email);
    }
    return names;
  });
  return { names, admins, shops, loading: computed(() => users.isLoading() || applications.isLoading()) };
}
