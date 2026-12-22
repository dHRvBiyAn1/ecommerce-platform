import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { Component, effect, inject, signal } from "@angular/core";
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import {
  LucideBell,
  LucideLogOut,
  LucideMenu,
  LucidePackage,
  LucideSearch,
  LucideSettings,
  LucideShoppingBag,
  LucideStore,
  LucideUserRound,
} from "@lucide/angular";
import { Dialog } from "@/components/dialog";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { SkipToContent } from "@/components/skip-to-content";
import { ThemeToggle } from "@/components/theme-toggle";
import { toast } from "@/components/toaster";
import { injectSignOut } from "@/lib/sign-out";
import { initials } from "@/lib/utils";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";

@Component({
  selector: "app-storefront-layout",
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Dialog,
    LucideBell,
    LucideLogOut,
    LucideMenu,
    LucidePackage,
    LucideSearch,
    LucideSettings,
    LucideShoppingBag,
    LucideStore,
    LucideUserRound,
    MobileBottomNav,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    SkipToContent,
    ThemeToggle,
  ],
  template: `
    <div class="flex min-h-screen flex-col">
      <app-skip-to-content />

      <div class="overflow-hidden border-b bg-primary text-primary-foreground" aria-hidden="true">
        <div class="flex animate-marquee whitespace-nowrap py-1.5 text-xs uppercase tracking-[0.18em]">
          @for (i of [1, 2, 3, 4, 5, 6]; track i) {
            <span class="mx-8 inline-flex items-center gap-2">
              <span class="text-accent">★</span> Free shipping over ₹499 <span class="text-accent">·</span> 30-day
              returns <span class="text-accent">·</span> COD on prepaid orders
            </span>
          }
        </div>
      </div>

      <div
        class="sticky top-0 z-40 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70"
      >
        <header class="container flex h-16 items-center gap-3 sm:gap-6">
          <a routerLink="/" class="group flex shrink-0 items-center gap-2" aria-label="Étoile home">
            <span
              class="grid h-9 w-9 place-items-center rounded-md bg-primary font-display text-lg font-bold text-accent transition-transform group-hover:scale-105"
              >É</span
            >
            <span class="hidden font-display text-xl font-semibold tracking-tight sm:inline">Étoile</span>
          </a>

          <nav class="hidden items-center gap-1 md:flex" aria-label="Primary">
            @for (n of nav; track n.label) {
              <a
                routerLink="/products"
                [queryParams]="n.query"
                routerLinkActive="text-foreground"
                ariaCurrentWhenActive="page"
                class="rounded-md px-3 py-2 text-sm font-medium transition-all hover:bg-secondary active:scale-95"
                >{{ n.label }}</a
              >
            }
          </nav>

          <form
            role="search"
            class="ml-auto hidden flex-1 items-center md:flex md:max-w-md"
            (submit)="onSearch($event)"
          >
            <label for="site-search" class="sr-only">Search products</label>
            <div class="relative w-full">
              <svg
                lucideSearch
                class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              ></svg>
              <input
                id="site-search"
                class="input pl-9"
                placeholder="Search products, SKUs, sellers"
                [value]="search()"
                (input)="search.set($any($event.target).value)"
              />
            </div>
          </form>

          <div class="ml-auto flex items-center gap-1 md:ml-0">
            <app-theme-toggle class="hidden md:block" />

            <a
              routerLink="/account/notifications"
              aria-label="Notifications"
              class="btn btn-ghost btn-icon hidden md:inline-flex"
            >
              <svg lucideBell></svg>
            </a>

            <a
              routerLink="/cart"
              class="btn btn-ghost btn-icon relative"
              [attr.aria-label]="'Cart, ' + cart.totalItems() + (cart.totalItems() === 1 ? ' item' : ' items')"
            >
              <svg lucideShoppingBag></svg>
              @if (cart.totalItems() > 0) {
                <span
                  class="absolute -right-1 -top-1 grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-foreground"
                  >{{ cart.totalItems() }}</span
                >
              }
            </a>

            @if (auth.isAuthenticated()) {
              <button
                type="button"
                class="btn btn-ghost btn-icon"
                aria-label="Account menu"
                [cdkMenuTriggerFor]="accountMenu"
                [cdkMenuPosition]="menuPosition"
              >
                <span
                  class="grid h-7 w-7 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
                  >{{ initials(auth.user()?.displayName ?? auth.user()?.email) }}</span
                >
              </button>
            } @else {
              <div class="hidden items-center gap-2 sm:flex">
                <a routerLink="/login" class="btn btn-ghost btn-sm">Sign in</a>
                <a routerLink="/register" class="btn btn-accent btn-sm">Join</a>
              </div>
            }

            <button
              type="button"
              class="btn btn-ghost btn-icon md:hidden"
              aria-label="Open menu"
              (click)="mobileOpen.set(true)"
            >
              <svg lucideMenu></svg>
            </button>
          </div>
        </header>
      </div>

      <ng-template #accountMenu>
        <div cdkMenu class="menu w-56">
          <div class="flex flex-col px-2 py-1.5">
            <span class="text-sm font-semibold text-muted-foreground">{{
              auth.user()?.displayName ?? "Account"
            }}</span>
            <span class="truncate text-xs lowercase text-muted-foreground">{{ auth.user()?.email }}</span>
          </div>
          <div role="separator" class="-mx-1 my-1 h-px bg-border"></div>
          <a cdkMenuItem class="menu-item" routerLink="/account/orders">
            <svg lucidePackage class="h-4 w-4"></svg> My orders
          </a>
          <a cdkMenuItem class="menu-item" routerLink="/account/profile">
            <svg lucideUserRound class="h-4 w-4"></svg> Profile
          </a>
          <a cdkMenuItem class="menu-item" routerLink="/account/notifications">
            <svg lucideBell class="h-4 w-4"></svg> Notifications
          </a>
          <div role="separator" class="-mx-1 my-1 h-px bg-border"></div>
          @if (auth.isSeller()) {
            <a cdkMenuItem class="menu-item" routerLink="/admin">
              <svg lucideSettings class="h-4 w-4"></svg> Seller / admin
            </a>
          } @else {
            <a cdkMenuItem class="menu-item" routerLink="/account/become-seller">
              <svg lucideStore class="h-4 w-4"></svg> Become a seller
            </a>
          }
          <div role="separator" class="-mx-1 my-1 h-px bg-border"></div>
          <button type="button" cdkMenuItem class="menu-item" (cdkMenuItemTriggered)="onLogout()">
            <svg lucideLogOut class="h-4 w-4"></svg> Sign out
          </button>
        </div>
      </ng-template>

      <dialog appDialog class="sheet" aria-label="Menu" [(open)]="mobileOpen">
        <div class="sheet-header"><h2 class="sheet-title">Étoile</h2></div>
        <div class="sheet-body space-y-6">
          <form role="search" (submit)="onSearch($event)">
            <label for="m-search" class="sr-only">Search</label>
            <div class="relative">
              <svg
                lucideSearch
                class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              ></svg>
              <input
                id="m-search"
                class="input pl-9"
                placeholder="Search"
                [value]="search()"
                (input)="search.set($any($event.target).value)"
              />
            </div>
          </form>
          <nav aria-label="Primary mobile" class="flex flex-col gap-1">
            @for (n of nav; track n.label) {
              <a
                routerLink="/products"
                [queryParams]="n.query"
                class="rounded-md px-3 py-2.5 text-base font-medium hover:bg-secondary"
                (click)="mobileOpen.set(false)"
                >{{ n.label }}</a
              >
            }
          </nav>
          <div class="border-t pt-4">
            <app-theme-toggle buttonClass="w-full justify-start gap-3 px-3" />
          </div>
          @if (!auth.isAuthenticated()) {
            <div class="grid grid-cols-2 gap-3 border-t pt-4">
              <a routerLink="/login" class="btn btn-outline" (click)="mobileOpen.set(false)">Sign in</a>
              <a routerLink="/register" class="btn btn-accent" (click)="mobileOpen.set(false)">Join</a>
            </div>
          }
        </div>
      </dialog>

      <main id="main-content" tabindex="-1" class="flex-1 pb-16 md:pb-0">
        <router-outlet />
      </main>

      <footer class="mt-16 border-t bg-primary text-primary-foreground md:mt-24">
        <div class="container grid gap-8 py-12 md:grid-cols-4">
          <div>
            <div class="flex items-center gap-2">
              <span
                class="grid h-9 w-9 place-items-center rounded-md bg-accent font-display text-lg font-bold text-accent-foreground"
                >É</span
              >
              <span class="font-display text-xl font-semibold tracking-tight">Étoile</span>
            </div>
            <p class="mt-4 max-w-xs text-sm text-primary-foreground/65">A modern marketplace for considered things.</p>
          </div>
          @for (column of footer; track column.title) {
            <div>
              <h4
                class="mb-4 font-display text-sm font-semibold uppercase tracking-[0.18em] text-primary-foreground/50"
              >
                {{ column.title }}
              </h4>
              <ul class="space-y-2 text-sm">
                @for (link of column.links; track link.label) {
                  <li>
                    <a
                      [routerLink]="link.path"
                      [queryParams]="link.query"
                      class="text-primary-foreground/85 transition-colors hover:text-accent"
                      >{{ link.label }}</a
                    >
                  </li>
                }
              </ul>
            </div>
          }
        </div>
        <div class="border-t border-primary-foreground/10">
          <div
            class="container flex flex-col items-start justify-between gap-2 py-6 text-xs uppercase tracking-[0.18em] text-primary-foreground/50 md:flex-row md:items-center"
          >
            <span>© {{ year }} Étoile.</span>
            <span>All goods are real. All transactions secured.</span>
          </div>
        </div>
      </footer>

      <app-mobile-bottom-nav />
    </div>
  `,
})
export class StorefrontLayout {
  private readonly router = inject(Router);
  private readonly signOut = injectSignOut();

  protected readonly auth = auth;
  protected readonly cart = cart;
  protected readonly initials = initials;
  protected readonly search = signal("");
  protected readonly mobileOpen = signal(false);
  protected readonly year = new Date().getFullYear();
  protected readonly menuPosition = [
    { originX: "end", originY: "bottom", overlayX: "end", overlayY: "top", offsetY: 6 } as const,
  ];

  protected readonly nav = [
    { label: "Shop" },
    { label: "New", query: { sort: "createdAt,desc" } },
    { label: "Sale", query: { minPrice: 0, maxPrice: 999 } },
  ];
  // An empty path stays on the current page: the help pages do not exist yet.
  protected readonly footer: {
    title: string;
    links: { label: string; path: string | string[]; query?: Record<string, string> }[];
  }[] = [
    {
      title: "Shop",
      links: [
        { label: "New arrivals", path: "/products", query: { sort: "createdAt,desc" } },
        { label: "All products", path: "/products" },
        { label: "Sellers", path: "/products" },
      ],
    },
    {
      title: "Account",
      links: [
        { label: "Sign in", path: "/login" },
        { label: "Create account", path: "/register" },
        { label: "Orders", path: "/account/orders" },
        { label: "Profile", path: "/account/profile" },
      ],
    },
    {
      title: "Help",
      links: [
        { label: "Returns", path: [] },
        { label: "Shipping", path: [] },
        { label: "Contact", path: [] },
      ],
    },
  ];

  constructor() {
    effect(() => {
      if (auth.isAuthenticated()) void cart.fetch();
    });
  }

  protected onSearch(event: Event) {
    event.preventDefault();
    const keyword = this.search().trim();
    if (!keyword) return;
    this.mobileOpen.set(false);
    void this.router.navigate(["/products"], { queryParams: { keyword } });
  }

  protected async onLogout() {
    await this.signOut("/");
    toast.success("Signed out");
  }
}
