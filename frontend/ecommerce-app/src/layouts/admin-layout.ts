import { NgTemplateOutlet } from "@angular/common";
import { Component, computed, signal } from "@angular/core";
import { RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import {
  LucideChevronLeft,
  LucideClipboardCheck,
  LucideDynamicIcon,
  LucideLayoutDashboard,
  LucideListChecks,
  LucideLogOut,
  LucideMenu,
  LucidePackage,
  LucideShieldCheck,
  LucideShoppingBag,
  LucideUsers,
} from "@lucide/angular";
import { Dialog } from "@/components/dialog";
import { SkipToContent } from "@/components/skip-to-content";
import { ThemeToggle } from "@/components/theme-toggle";
import { injectSignOut } from "@/lib/sign-out";
import { initials } from "@/lib/utils";
import { auth } from "@/stores/auth";

const ITEMS = [
  { to: "/admin", label: "Overview", icon: LucideLayoutDashboard },
  { to: "/admin/products", label: "Products", icon: LucidePackage },
  { to: "/admin/inventory", label: "Inventory", icon: LucideListChecks },
  { to: "/admin/orders", label: "Orders", icon: LucideShoppingBag },
  { to: "/admin/users", label: "Users", icon: LucideUsers, admin: true },
  { to: "/admin/seller-applications", label: "Seller applications", icon: LucideShieldCheck, admin: true },
  { to: "/admin/product-approvals", label: "Product approvals", icon: LucideClipboardCheck, admin: true },
];

@Component({
  selector: "app-admin-layout",
  imports: [
    Dialog,
    LucideChevronLeft,
    LucideDynamicIcon,
    LucideLogOut,
    LucideMenu,
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    SkipToContent,
    ThemeToggle,
  ],
  template: `
    <ng-template #sidebar>
      <div class="px-6 pt-6">
        <a
          routerLink="/"
          class="inline-flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-primary-foreground/60 transition-colors hover:text-accent"
        >
          <svg lucideChevronLeft class="h-3 w-3"></svg> Back to store
        </a>
        <div class="mt-3 font-display text-2xl font-semibold tracking-tight">Console</div>
        <div class="separator my-4 bg-primary-foreground/10"></div>
      </div>

      <nav class="flex-1 px-3" aria-label="Admin">
        @for (item of items(); track item.to) {
          <a
            [routerLink]="item.to"
            routerLinkActive
            #active="routerLinkActive"
            [routerLinkActiveOptions]="{ exact: item.to === '/admin' }"
            ariaCurrentWhenActive="page"
            class="mb-1 flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors"
            [class]="
              active.isActive
                ? 'bg-accent text-accent-foreground'
                : 'text-primary-foreground/70 hover:bg-primary-foreground/5 hover:text-primary-foreground'
            "
            (click)="mobileOpen.set(false)"
          >
            <svg [lucideIcon]="item.icon" class="h-4 w-4"></svg>
            {{ item.label }}
          </a>
        }
      </nav>

      <div class="border-t border-primary-foreground/10 p-4">
        <div class="flex items-center gap-3">
          <span
            class="grid h-9 w-9 place-items-center rounded-full bg-accent font-display text-sm font-bold text-accent-foreground"
            >{{ initials(auth.user()?.displayName ?? auth.user()?.email) }}</span
          >
          <div class="min-w-0">
            <div class="truncate text-sm font-medium">{{ auth.user()?.displayName ?? "—" }}</div>
            <div class="truncate text-xs text-primary-foreground/50">{{ auth.user()?.email }}</div>
          </div>
        </div>
        <button
          type="button"
          class="btn btn-ghost btn-sm mt-3 w-full justify-start text-primary-foreground/70 hover:bg-primary-foreground/10 hover:text-primary-foreground"
          (click)="signOut('/')"
        >
          <svg lucideLogOut></svg> Sign out
        </button>
      </div>
    </ng-template>

    <div class="grid min-h-screen lg:grid-cols-[16rem_1fr]">
      <app-skip-to-content class="contents" />

      <aside class="hidden border-r bg-primary text-primary-foreground lg:flex lg:flex-col">
        <ng-container [ngTemplateOutlet]="sidebar" />
      </aside>

      <div class="lg:hidden">
        <header class="sticky top-0 z-40 flex h-14 items-center justify-between border-b bg-background px-4">
          <button
            type="button"
            class="btn btn-ghost btn-sm -ml-2"
            aria-label="Open menu"
            (click)="mobileOpen.set(true)"
          >
            <svg lucideMenu></svg>
          </button>
          <span class="font-display text-base font-semibold">Console</span>
          <app-theme-toggle />
        </header>

        <dialog
          appDialog
          class="sheet bg-primary text-primary-foreground"
          aria-label="Console menu"
          [(open)]="mobileOpen"
        >
          <div class="sheet-header border-primary-foreground/10 bg-primary supports-[backdrop-filter]:bg-primary">
            <h2 class="sheet-title">Console</h2>
          </div>
          <div class="sheet-body flex flex-col p-0">
            <div class="flex h-full flex-col">
              <ng-container [ngTemplateOutlet]="sidebar" />
            </div>
          </div>
        </dialog>
      </div>

      <main id="main-content" tabindex="-1" class="min-w-0 bg-background">
        <div class="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-10">
          <router-outlet />
        </div>
      </main>
    </div>
  `,
})
export class AdminLayout {
  protected readonly auth = auth;
  protected readonly initials = initials;
  protected readonly signOut = injectSignOut();
  protected readonly mobileOpen = signal(false);
  protected readonly items = computed(() => ITEMS.filter((item) => !item.admin || auth.isAdmin()));
}
