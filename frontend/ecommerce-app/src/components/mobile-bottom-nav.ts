import { Component } from "@angular/core";
import { RouterLink, RouterLinkActive } from "@angular/router";
import {
  LucideDynamicIcon,
  LucideHeart,
  LucideHouse,
  LucideLayoutGrid,
  LucideShoppingCart,
  LucideUserRound,
} from "@lucide/angular";
import { cart } from "@/stores/cart";

/** Bottom navigation of the shop on small screens. */
@Component({
  selector: "app-mobile-bottom-nav",
  imports: [RouterLink, RouterLinkActive, LucideDynamicIcon],
  template: `
    <nav
      aria-label="Primary"
      class="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul class="grid grid-cols-5">
        @for (item of items; track item.label) {
          <li>
            <a
              [routerLink]="item.path"
              routerLinkActive="text-foreground"
              #active="routerLinkActive"
              [routerLinkActiveOptions]="{
                paths: item.path === '/' ? 'exact' : 'subset',
                queryParams: 'ignored',
                matrixParams: 'ignored',
                fragment: 'ignored',
              }"
              ariaCurrentWhenActive="page"
              class="flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors"
              [class.text-muted-foreground]="!active.isActive"
            >
              <span class="relative">
                <svg [lucideIcon]="item.icon" class="size-5"></svg>
                @if (item.path === "/cart" && cart.totalItems() > 0) {
                  <span
                    class="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[9px] font-bold text-accent-foreground"
                    >{{ cart.totalItems() > 99 ? "99+" : cart.totalItems() }}</span
                  >
                }
              </span>
              <span>{{ item.label }}</span>
            </a>
          </li>
        }
      </ul>
    </nav>
  `,
})
export class MobileBottomNav {
  protected readonly cart = cart;
  protected readonly items = [
    { path: "/", label: "Home", icon: LucideHouse },
    { path: "/products", label: "Shop", icon: LucideLayoutGrid },
    { path: "/account/saved", label: "Saved", icon: LucideHeart },
    { path: "/cart", label: "Cart", icon: LucideShoppingCart },
    { path: "/account/orders", label: "Account", icon: LucideUserRound },
  ];
}
