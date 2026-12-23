import { inject } from "@angular/core";
import { Router } from "@angular/router";
import type { Product } from "@/api/types";
import { toast } from "@/components/toaster";
import { errorMessage } from "@/lib/utils";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
import { saved } from "@/stores/saved";

/** What a customer can do with a product, with the messages that go with it. */
export function injectShopping() {
  const router = inject(Router);

  /** Tells a guest to sign in and brings them back here after. */
  const needsSignIn = (reason: string) => {
    if (auth.isAuthenticated()) return false;
    const signIn = () => void router.navigate(["/login"], { state: { from: router.url } });
    toast.error(reason, { action: { label: "Sign in", onClick: signIn } });
    return true;
  };

  return {
    needsSignIn,

    async toggleSaved(product: Product) {
      if (needsSignIn("Sign in to save products")) return;
      try {
        await saved.toggle(product);
      } catch (err) {
        toast.error(errorMessage(err, "Could not save this product"));
      }
    },

    /** Says if it worked. */
    async addToCart(product: Product, quantity = 1): Promise<boolean> {
      try {
        await cart.add(product, quantity);
        const open = () => void router.navigate(["/cart"]);
        toast.success(`${product.name} is in your cart`, { action: { label: "View cart", onClick: open } });
        return true;
      } catch (err) {
        toast.error(errorMessage(err, "Could not add to cart"));
        return false;
      }
    },
  };
}
