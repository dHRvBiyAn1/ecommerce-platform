import { signal } from "@angular/core";
import { addToWishlist, getWishlist, removeFromWishlist } from "@/api/products";
import type { Product } from "@/api/types";

const items = signal<Product[]>([]);
const has = (id: string) => items().some((p) => p.id === id);

/** The products a signed-in customer keeps for later, latest first. */
export const saved = {
  items: items.asReadonly(),
  has,

  async fetch(): Promise<void> {
    try {
      items.set(await getWishlist());
    } catch (err) {
      console.error("Failed to fetch saved products", err);
    }
  },

  /** Shows the change at once and takes it back when the server refuses it. */
  async toggle(product: Product): Promise<void> {
    const add = !has(product.id);
    const show = (on: boolean) =>
      items.update((all) => [...(on ? [product] : []), ...all.filter((p) => p.id !== product.id)]);
    show(add);
    try {
      await (add ? addToWishlist : removeFromWishlist)(product.id);
    } catch (err) {
      show(!add);
      throw err;
    }
  },

  clear: () => items.set([]),
};
