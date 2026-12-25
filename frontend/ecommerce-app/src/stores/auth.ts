import { computed } from "@angular/core";
import { jwtDecode } from "jwt-decode";
import type { UserProfile } from "@/api/types";
import { persisted } from "@/lib/persisted";

/** ROLE_SUPPORT counts as a customer for now. */
export type Role = "guest" | "customer" | "seller" | "admin";

interface JwtPayload {
  sub: string;
  roles?: string[];
  exp?: number;
  phone_missing?: boolean;
}

function decode(token: string | null): JwtPayload | null {
  if (!token) return null;
  try {
    return jwtDecode<JwtPayload>(token);
  } catch {
    return null;
  }
}

const { state, patch } = persisted("ecom-auth", {
  accessToken: null as string | null,
  user: null as UserProfile | null,
});
const claims = computed(() => decode(state().accessToken));

export const auth = {
  accessToken: () => state().accessToken,
  user: () => state().user,
  setAccessToken: (accessToken: string | null) => patch({ accessToken }),
  setUser: (user: UserProfile | null) => patch({ user }),
  clear: () => patch({ accessToken: null, user: null }),

  /** The same rule as User.needsPhone on the server. */
  needsPhone: () => !auth.isAdmin() && (auth.hasRole("CUSTOMER") || auth.hasRole("SELLER")),
  /** The server gives such an account no permissions until it has a mobile number. */
  lacksPhone: () => auth.isAuthenticated() && Boolean(claims()?.phone_missing),

  hasRole(role: string): boolean {
    const want = role.startsWith("ROLE_") ? role : `ROLE_${role}`;
    return Boolean(claims()?.roles?.includes(want));
  },
  owns: (userId: string) => claims()?.sub === userId,
  isAdmin: () => auth.hasRole("ADMIN"),
  isSeller: () => auth.hasRole("SELLER"),
  /** The one role that decides what the site shows. An account can hold several, the strongest counts. */
  role(): Role {
    if (!auth.isAuthenticated()) return "guest";
    if (auth.isAdmin()) return "admin";
    return auth.isSeller() ? "seller" : "customer";
  },
  isAuthenticated(): boolean {
    const c = claims();
    return Boolean(c) && !(c?.exp && c.exp * 1000 < Date.now());
  },
};
