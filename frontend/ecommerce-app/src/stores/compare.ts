import { signal } from "@angular/core";
import type { Product } from "@/api/types";

export const COMPARE_MAX = 4;

const items = signal<Product[]>([]);
const has = (id: string) => items().some((p) => p.id === id);

/** The products picked to look at side by side. */
export const compare = {
  items: items.asReadonly(),
  has,
  isFull: () => items().length >= COMPARE_MAX,
  toggle: (product: Product) =>
    items.update((all) => (has(product.id) ? all.filter((p) => p.id !== product.id) : [...all, product])),
  clear: () => items.set([]),
};
