import { Component, computed, input } from "@angular/core";
import {
  LucideArmchair,
  LucideCookingPot,
  LucideDroplets,
  LucideDynamicIcon,
  type LucideIconInput,
  LucideLaptop,
  LucideNotebookPen,
  LucidePackage,
  LucideShirt,
  LucideShoppingBag,
  LucideTent,
} from "@lucide/angular";
import { tileFor } from "@/lib/utils";

const ICONS: Record<string, LucideIconInput> = {
  "cat-apparel": LucideShirt,
  "cat-bags": LucideShoppingBag,
  "cat-home": LucideArmchair,
  "cat-kitchen": LucideCookingPot,
  "cat-stationery": LucideNotebookPen,
  "cat-tech": LucideLaptop,
  "cat-outdoor": LucideTent,
  "cat-grooming": LucideDroplets,
};

/** The product photo, or a soft tile with the icon of its category. */
@Component({
  selector: "app-product-art",
  imports: [LucideDynamicIcon],
  host: {
    class: "product-art",
    "[class.aspect-square]": "ratio() === 'square'",
    "[class.aspect-[3/4]]": "ratio() === 'portrait'",
    "[class.aspect-[11/10]]": "ratio() === 'wide'",
  },
  template: `
    <div
      class="absolute inset-0 bg-cover bg-center transition-transform duration-500 group-hover:scale-[1.03]"
      [style.background-image]="background()"
    ></div>
    @if (!imageUrl()) {
      <svg [lucideIcon]="icon()" aria-hidden="true" class="relative h-auto w-[13%] min-w-4 stroke-[1.5] text-[#0C0F19]/30"></svg>
    }
  `,
})
export class ProductArt {
  readonly seed = input.required<string>();
  readonly ratio = input<"square" | "portrait" | "wide">("square");
  readonly category = input<string>();
  readonly imageUrl = input<string | null>();

  protected readonly icon = computed(() => ICONS[this.category() ?? ""] ?? LucidePackage);
  protected readonly background = computed(() => {
    const url = this.imageUrl();
    return url ? `url(${JSON.stringify(url)})` : tileFor(this.seed());
  });
}
