import { Component } from "@angular/core";
import { RouterLink, RouterLinkActive } from "@angular/router";
import {
  LucideDynamicIcon,
  LucideHouse,
  LucideSearch,
  LucideShoppingBag,
  LucideSparkles,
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
      class="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/80 md:hidden"
    >
      <ul class="grid grid-cols-5">
        @for (item of items; track item.label) {
          <li>
            <a
              [routerLink]="item.path"
              [queryParams]="item.query"
              routerLinkActive="text-accent"
              #active="routerLinkActive"
              [routerLinkActiveOptions]="{
                paths: item.path === '/' ? 'exact' : 'subset',
                queryParams: 'ignored',
                matrixParams: 'ignored',
                fragment: 'ignored',
              }"
              ariaCurrentWhenActive="page"
              class="flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors"
              [class.text-muted-foreground]="!active.isActive"
            >
              <span class="relative">
                <svg [lucideIcon]="item.icon" class="h-5 w-5"></svg>
                @if (item.path === "/cart" && cart.totalItems() > 0) {
                  <span
                    class="absolute -right-2 -top-1.5 grid h-4 min-w-[1rem] place-items-center rounded-full bg-accent px-1 text-[9px] font-bold text-accent-foreground"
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
    { path: "/products", label: "Shop", icon: LucideSearch },
    { path: "/products", query: { sort: "createdAt,desc" }, label: "New", icon: LucideSparkles },
    { path: "/cart", label: "Bag", icon: LucideShoppingBag },
    { path: "/account/orders", label: "Account", icon: LucideUserRound },
  ];
}
