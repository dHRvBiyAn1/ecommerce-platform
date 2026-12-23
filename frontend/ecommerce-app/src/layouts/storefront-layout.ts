import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { Component, ElementRef, computed, effect, inject, signal, viewChild } from "@angular/core";
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import {
  LucideArrowRight,
  LucideBell,
  LucideCheck,
  LucideChevronDown,
  LucideHeart,
  LucideLogOut,
  LucideMenu,
  LucidePackage,
  LucideSearch,
  LucideSettings,
  LucideShoppingCart,
  LucideStore,
  LucideUserRound,
  LucideZap,
} from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { subscribeToNewsletter } from "@/api/notifications";
import { listCategories } from "@/api/products";
import { Dialog } from "@/components/dialog";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { SkipToContent } from "@/components/skip-to-content";
import { ThemeToggle } from "@/components/theme-toggle";
import { toast } from "@/components/toaster";
import { injectSignOut } from "@/lib/sign-out";
import { errorMessage, initials } from "@/lib/utils";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
import { saved } from "@/stores/saved";

interface NavLink {
  label: string;
  path: string;
  query?: Record<string, string>;
  badge?: string;
}

@Component({
  selector: "app-storefront-layout",
  host: { "(document:keydown.meta.k)": "focusSearch($event)", "(document:keydown.control.k)": "focusSearch($event)" },
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Dialog,
    LucideArrowRight,
    LucideBell,
    LucideCheck,
    LucideChevronDown,
    LucideHeart,
    LucideLogOut,
    LucideMenu,
    LucidePackage,
    LucideSearch,
    LucideSettings,
    LucideShoppingCart,
    LucideStore,
    LucideUserRound,
    LucideZap,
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

      <div class="bg-[#0C0F19] text-white">
        <div class="container flex h-9 items-center justify-center text-xs md:justify-between">
          <span class="hidden w-40 text-white/60 md:block">EN · INR</span>
          <span class="flex items-center gap-1.5 font-medium">
            <svg lucideZap class="size-3.5 fill-accent text-[#CAF235]"></svg> Free shipping on orders over ₹499
          </span>
          <span class="hidden w-40 justify-end gap-5 text-white/60 md:flex">
            <a routerLink="/account/orders" class="hover:text-white">Track order</a>
            <a routerLink="/help" class="hover:text-white">Help</a>
          </span>
        </div>
      </div>

      <div class="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
        <header class="container flex h-16 items-center gap-2 md:gap-6">
          <button
            type="button"
            class="btn btn-ghost btn-icon -ml-2 lg:hidden"
            aria-label="Open menu"
            (click)="mobileOpen.set(true)"
          >
            <svg lucideMenu></svg>
          </button>
          <a routerLink="/" class="flex shrink-0 items-baseline text-xl font-semibold tracking-tighter" aria-label="Étoile home"
            >Étoile<span class="ml-0.5 size-1.5 rounded-full bg-accent"></span
          ></a>

          <nav class="hidden items-center gap-5 text-sm lg:flex" aria-label="Categories">
            @for (n of nav(); track n.label) {
              <a
                [routerLink]="n.path"
                [queryParams]="n.query"
                routerLinkActive="!text-foreground font-medium"
                [routerLinkActiveOptions]="{ paths: 'exact', queryParams: 'subset', matrixParams: 'ignored', fragment: 'ignored' }"
                ariaCurrentWhenActive="page"
                class="flex items-center gap-1.5 whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
                >{{ n.label }}
                @if (n.badge) {
                  <span class="badge badge-accent px-2 text-[10px]">{{ n.badge }}</span>
                }
              </a>
            }
          </nav>

          <form role="search" class="relative ml-auto hidden w-full max-w-xs md:block" (submit)="onSearch($event)">
            <label for="site-search" class="sr-only">Search products</label>
            <svg
              lucideSearch
              class="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            ></svg>
            <input
              #searchBox
              id="site-search"
              class="input rounded-full border-transparent bg-secondary pl-10 pr-12"
              placeholder="Search products…"
              aria-keyshortcuts="Meta+K Control+K"
              [value]="search()"
              (input)="search.set($any($event.target).value)"
            />
            <kbd
              class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border bg-background px-1.5 py-0.5 font-sans text-[10px] text-muted-foreground"
              >{{ shortcut }}</kbd
            >
          </form>

          <div class="ml-auto flex items-center gap-0.5 md:ml-0">
            <app-theme-toggle class="hidden md:block" />
            @if (auth.isAuthenticated()) {
              <button
                type="button"
                class="btn btn-ghost btn-icon"
                aria-label="Account menu"
                [cdkMenuTriggerFor]="accountMenu"
                [cdkMenuPosition]="menuPosition"
              >
                <span
                  class="grid size-7 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground"
                  >{{ initials(auth.user()?.displayName ?? auth.user()?.email) }}</span
                >
              </button>
            } @else {
              <a routerLink="/login" class="btn btn-ghost btn-icon" aria-label="Sign in"><svg lucideUserRound></svg></a>
            }
            <a
              routerLink="/account/saved"
              class="btn btn-ghost btn-icon relative hidden md:inline-flex"
              [attr.aria-label]="'Saved products, ' + saved.items().length"
            >
              <svg lucideHeart></svg>
              @if (saved.items().length > 0) {
                <span class="absolute right-2 top-2 size-2 rounded-full bg-red-500 ring-2 ring-background"></span>
              }
            </a>
            <a
              routerLink="/cart"
              class="btn btn-ghost btn-icon relative bg-secondary"
              [attr.aria-label]="'Cart, ' + cart.totalItems() + (cart.totalItems() === 1 ? ' item' : ' items')"
            >
              <svg lucideShoppingCart></svg>
              <!-- Built anew for every count, so that it pops. -->
              @for (count of [cart.totalItems()]; track count) {
                @if (count > 0) {
                  <span
                    class="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 animate-pop place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-accent-foreground"
                    >{{ count }}</span
                  >
                }
              }
            </a>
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
            @for (n of [allProducts].concat(nav()); track n.label) {
              <a
                [routerLink]="n.path"
                [queryParams]="n.query"
                class="flex items-center gap-2 rounded-lg px-3 py-2.5 text-base font-medium hover:bg-secondary"
                (click)="mobileOpen.set(false)"
                >{{ n.label }}
                @if (n.badge) {
                  <span class="badge badge-accent px-2 text-[10px]">{{ n.badge }}</span>
                }
              </a>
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

      <main id="main-content" tabindex="-1" class="flex-1 focus:outline-none">
        <router-outlet />
      </main>

      <footer class="mt-16 bg-secondary pb-16 md:mt-20 md:pb-0">
        <div class="container py-10 md:py-14">
          <div class="grid gap-x-8 md:grid-cols-3 lg:grid-cols-[1.6fr_1fr_1fr_1fr_1.6fr]">
            <div class="mb-6 md:col-span-3 lg:col-span-1">
              <span class="flex items-baseline text-xl font-semibold tracking-tighter"
                >Étoile<span class="ml-0.5 size-1.5 rounded-full bg-accent"></span
              ></span>
              <p class="mt-3 max-w-xs text-sm text-muted-foreground">
                A modern marketplace for considered things. Made by independent sellers.
              </p>
            </div>
            @for (column of footer(); track column.title) {
              <details class="group border-b py-3 md:border-0 md:py-0" [open]="wide">
                <summary
                  class="flex cursor-pointer list-none items-center justify-between text-sm font-medium md:pointer-events-none md:mb-3 [&::-webkit-details-marker]:hidden"
                  [attr.tabindex]="wide ? -1 : null"
                >
                  {{ column.title }}
                  <svg lucideChevronDown class="size-4 transition-transform group-open:rotate-180 md:hidden"></svg>
                </summary>
                <ul class="space-y-2.5 pt-3 text-sm text-muted-foreground md:pt-0">
                  @for (link of column.links; track link.label) {
                    <li>
                      <a [routerLink]="link.path" [queryParams]="link.query" class="hover:text-foreground">{{ link.label }}</a>
                    </li>
                  }
                </ul>
              </details>
            }
            <form class="mt-8 md:col-span-3 lg:col-span-1 lg:mt-0" (submit)="onNewsletter($event)">
              <label for="newsletter" class="text-sm font-medium">Stay in the loop</label>
              <p class="mb-3 mt-1 text-sm text-muted-foreground">New products and deals by email.</p>
              @if (subscribed()) {
                <p class="flex h-11 animate-rise items-center gap-2 text-sm font-medium" role="status">
                  <svg lucideCheck class="size-4"></svg> You are on the list.
                </p>
              } @else {
                <div class="relative max-w-sm">
                  <input
                    id="newsletter"
                    type="email"
                    name="email"
                    required
                    maxlength="254"
                    autocomplete="email"
                    placeholder="Email address"
                    class="input h-11 rounded-full pl-4 pr-12"
                  />
                  <button type="submit" class="btn btn-primary absolute right-1 top-1 size-9 p-0" aria-label="Sign up">
                    <svg lucideArrowRight></svg>
                  </button>
                </div>
              }
            </form>
          </div>
          <div
            class="mt-8 flex flex-wrap items-center justify-between gap-4 text-xs text-muted-foreground md:border-t md:pt-6"
          >
            <span>© {{ year }} Étoile. All rights reserved.</span>
            <span class="flex gap-5">
              <a routerLink="/privacy" class="hover:text-foreground">Privacy</a>
              <a routerLink="/cookies" class="hover:text-foreground">Cookies</a>
              <a routerLink="/accessibility" class="hover:text-foreground">Accessibility</a>
            </span>
            <span class="flex gap-1.5" aria-label="We accept Visa, Mastercard and American Express">
              @for (card of ["VISA", "MC", "AMEX"]; track card) {
                <span class="rounded-md border bg-background px-2 py-1 text-[10px] font-semibold" aria-hidden="true">{{ card }}</span>
              }
            </span>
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
  protected readonly saved = saved;
  private readonly searchBox = viewChild.required<ElementRef<HTMLInputElement>>("searchBox");
  protected readonly initials = initials;
  protected readonly search = signal("");
  protected readonly mobileOpen = signal(false);
  protected readonly subscribed = signal(false);
  protected readonly year = new Date().getFullYear();
  protected readonly menuPosition = [
    { originX: "end", originY: "bottom", overlayX: "end", overlayY: "top", offsetY: 6 } as const,
  ];

  /** Opens the footer lists, which fold up on a phone. */
  protected readonly wide = window.matchMedia("(min-width: 768px)").matches;
  protected readonly shortcut = navigator.platform.startsWith("Mac") ? "⌘K" : "Ctrl K";

  private readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));
  protected readonly allProducts: NavLink = { label: "Shop all", path: "/products" };
  protected readonly nav = computed<NavLink[]>(() => [
    ...(this.categories.data() ?? []).slice(0, 5).map((c) => ({ label: c.name, path: "/products", query: { category: c.id } })),
    { label: "Deals", path: "/products", query: { onSale: "true" }, badge: "Sale" },
  ]);
  protected readonly footer = computed<{ title: string; links: NavLink[] }[]>(() => [
    { title: "Shop", links: [this.allProducts, ...this.nav()] },
    {
      title: "Support",
      links: [
        { label: "Help centre", path: "/help" },
        { label: "Track order", path: "/account/orders" },
        { label: "Shipping", path: "/shipping" },
        { label: "Saved products", path: "/account/saved" },
      ],
    },
    {
      title: "Company",
      links: [
        { label: "About", path: "/about" },
        { label: "Sell on Étoile", path: "/account/become-seller" },
      ],
    },
  ]);

  constructor() {
    effect(() => {
      if (!auth.isAuthenticated()) return saved.clear();
      void cart.fetch();
      void saved.fetch();
    });
  }

  protected focusSearch(event: Event) {
    event.preventDefault();
    this.searchBox().nativeElement.focus();
  }

  protected onSearch(event: Event) {
    event.preventDefault();
    const keyword = this.search().trim();
    if (!keyword) return;
    this.mobileOpen.set(false);
    void this.router.navigate(["/products"], { queryParams: { keyword } });
  }

  protected async onNewsletter(event: Event) {
    event.preventDefault();
    const email = String(new FormData(event.target as HTMLFormElement).get("email"));
    try {
      await subscribeToNewsletter(email);
      this.subscribed.set(true);
    } catch (err) {
      toast.error(errorMessage(err, "Could not sign you up. Please try again."));
    }
  }

  protected async onLogout() {
    await this.signOut("/");
    toast.success("Signed out");
  }
}
