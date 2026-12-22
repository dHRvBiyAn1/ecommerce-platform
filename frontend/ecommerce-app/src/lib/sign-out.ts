import { inject } from "@angular/core";
import { Router } from "@angular/router";
import { QueryClient } from "@tanstack/angular-query";
import { logout } from "@/api/auth";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";

/** Signs the user out here even when the server cannot be reached, then opens the given page. */
export function injectSignOut() {
  const router = inject(Router);
  const queryClient = inject(QueryClient);
  return async (goTo: string) => {
    await logout().catch(() => undefined);
    auth.clear();
    await cart.clear();
    queryClient.clear();
    await router.navigateByUrl(goTo);
  };
}
