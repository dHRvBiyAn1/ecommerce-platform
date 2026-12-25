import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { NgTemplateOutlet } from "@angular/common";
import { Component, computed, signal } from "@angular/core";
import { RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import {
  LucideBoxes,
  LucideChartNoAxesColumn,
  LucideChevronsUpDown,
  LucideClipboardCheck,
  LucideDynamicIcon,
  LucideEllipsis,
  LucideLayoutGrid,
  LucideLogOut,
  LucideMenu,
  LucideMoon,
  LucidePackage,
  LucidePercent,
  LucideStar,
  LucideStore,
  LucideTag,
  LucideUserRound,
  LucideUserRoundCheck,
} from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { listOrdersByStatus } from "@/api/orders";
import { listByApprovalStatus } from "@/api/products";
import { listAllReviews } from "@/api/reviews";
import { listSellerApplications } from "@/api/seller";
import { Dialog } from "@/components/dialog";
import { SkipToContent } from "@/components/skip-to-content";
import { injectSignOut } from "@/lib/sign-out";
import { isDark, toggleTheme } from "@/lib/theme";
import { initials } from "@/lib/utils";
import { auth } from "@/stores/auth";

@Component({
  selector: "app-admin-layout",
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Dialog,
    LucideChevronsUpDown,
    LucideDynamicIcon,
    LucideEllipsis,
    LucideLogOut,
    LucideMenu,
    LucideMoon,
    LucideStore,
    LucideUserRound,
    NgTemplateOutlet,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    SkipToContent,
  ],
  template: `
    <ng-template #sidebar>
      <div class="flex h-full flex-col gap-1 p-3">
        <button
          type="button"
          class="mb-2 flex items-center gap-3 rounded-xl bg-secondary px-3 py-2.5 text-left transition-colors hover:bg-secondary/70"
          [cdkMenuTriggerFor]="storeMenu"
        >
          <span class="flex items-baseline font-semibold tracking-tighter"
            >Étoile<span class="ml-0.5 size-1.5 rounded-full bg-accent"></span
          ></span>
          <span class="min-w-0 flex-1 text-xs">
            <span class="block font-medium">{{ auth.isAdmin() ? "Marketplace" : "My shop" }}</span>
            <span class="block text-muted-foreground">{{ auth.isAdmin() ? "Admin" : "Seller" }}</span>
          </span>
          <svg lucideChevronsUpDown class="size-3.5 text-muted-foreground"></svg>
        </button>

        <nav class="flex-1 overflow-y-auto" aria-label="Admin">
          @for (group of groups(); track $index) {
            @if (group.title) {
              <p class="mb-1 mt-5 px-3 text-[11px] uppercase tracking-wide text-muted-foreground">{{ group.title }}</p>
            }
            @for (item of group.items; track item.to) {
              <a
                [routerLink]="item.to"
                routerLinkActive="!bg-primary !text-primary-foreground"
                [routerLinkActiveOptions]="{ exact: item.to === '/admin' }"
                ariaCurrentWhenActive="page"
                class="mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200 hover:bg-secondary"
                (click)="menuOpen.set(false)"
              >
                <svg [lucideIcon]="item.icon" class="size-4"></svg>
                <span class="flex-1">{{ item.label }}</span>
                @if (item.count) {
                  <span class="rounded-full bg-secondary px-1.5 text-[11px] tabular-nums text-muted-foreground">{{
                    item.count
                  }}</span>
                }
              </a>
            }
          }
        </nav>

        @if (toReview(); as n) {
          <div class="mb-1 rounded-xl bg-accent/40 p-3 text-xs dark:bg-accent/15">
            <p class="font-semibold">{{ n }} {{ n === 1 ? "product" : "products" }} to review</p>
            <p class="mt-1 text-foreground/70">Sellers are waiting for your approval.</p>
            <a routerLink="/admin/product-approvals" class="btn btn-primary btn-sm mt-2.5 h-8 w-full" (click)="menuOpen.set(false)"
              >Review</a
            >
          </div>
        }

        <button
          type="button"
          class="flex items-center gap-3 rounded-xl p-2 text-left transition-colors hover:bg-secondary"
          aria-label="Account menu"
          [cdkMenuTriggerFor]="userMenu"
        >
          <span class="grid size-8 place-items-center rounded-full bg-[#0C0F19] text-[11px] font-semibold text-[#CAF235] dark:bg-white/10">{{
            initials(auth.user()?.displayName ?? auth.user()?.email)
          }}</span>
          <span class="min-w-0 flex-1 text-xs">
            <span class="block truncate font-medium">{{ auth.user()?.displayName ?? "Account" }}</span>
            <span class="block truncate text-muted-foreground">{{ auth.user()?.email }}</span>
          </span>
          <svg lucideEllipsis class="size-4 text-muted-foreground"></svg>
        </button>
      </div>
    </ng-template>

    <ng-template #storeMenu>
      <div cdkMenu class="menu w-52">
        <a cdkMenuItem class="menu-item" routerLink="/"><svg lucideStore class="size-4"></svg> View shop</a>
        <button type="button" cdkMenuItem class="menu-item" (cdkMenuItemTriggered)="toggleTheme()">
          <svg lucideMoon class="size-4"></svg> {{ isDark() ? "Light theme" : "Dark theme" }}
        </button>
      </div>
    </ng-template>
    <ng-template #userMenu>
      <div cdkMenu class="menu w-52">
        <a cdkMenuItem class="menu-item" routerLink="/account/profile"><svg lucideUserRound class="size-4"></svg> Profile</a>
        <button type="button" cdkMenuItem class="menu-item" (cdkMenuItemTriggered)="signOut('/')">
          <svg lucideLogOut class="size-4"></svg> Sign out
        </button>
      </div>
    </ng-template>

    <div class="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <app-skip-to-content class="contents" />
      <aside class="sticky top-0 hidden h-screen border-r bg-background lg:block">
        <ng-container [ngTemplateOutlet]="sidebar" />
      </aside>

      <main id="main-content" tabindex="-1" class="min-h-screen min-w-0 bg-secondary p-4 dark:bg-background pb-24 focus:outline-none lg:p-6 md:[&:has(.fixed-table)>:last-child]:flex md:[&:has(.fixed-table)>:last-child]:flex-col [@media(min-width:768px)_and_(max-width:1023px)_and_(min-height:640px)]:[&:has(.fixed-table)>:last-child]:h-[calc(100dvh-7rem)] [@media(min-width:1024px)_and_(min-height:640px)]:[&:has(.fixed-table)>:last-child]:h-[calc(100dvh-3rem)]">
        <router-outlet />
      </main>
    </div>

    <nav
      aria-label="Admin, small screen"
      class="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t bg-background/95 pb-[env(safe-area-inset-bottom)] text-[11px] font-medium text-muted-foreground backdrop-blur lg:hidden"
    >
      @for (item of groups()[0].items.slice(0, 4); track item.to) {
        <a
          [routerLink]="item.to"
          routerLinkActive="text-foreground"
          [routerLinkActiveOptions]="{ exact: item.to === '/admin' }"
          ariaCurrentWhenActive="page"
          class="flex h-14 flex-col items-center justify-center gap-1"
        >
          <svg [lucideIcon]="item.icon" class="size-5"></svg> {{ item.label }}
        </a>
      }
      <button type="button" class="flex h-14 flex-col items-center justify-center gap-1" (click)="menuOpen.set(true)">
        <svg lucideMenu class="size-5"></svg> More
      </button>
    </nav>
    <dialog appDialog class="sheet" aria-label="Menu" [(open)]="menuOpen">
      <div class="h-dvh pt-8"><ng-container [ngTemplateOutlet]="sidebar" /></div>
    </dialog>
  `,
})
export class AdminLayout {
  protected readonly auth = auth;
  protected readonly initials = initials;
  protected readonly isDark = isDark;
  protected readonly toggleTheme = toggleTheme;
  protected readonly signOut = injectSignOut();
  protected readonly menuOpen = signal(false);

  // One row is enough: only the total is shown.
  private readonly orders = injectQuery(() => ({
    queryKey: ["admin", "count", "orders"],
    queryFn: () => listOrdersByStatus("CONFIRMED", 0, 1),
    enabled: auth.isAdmin(),
  }));
  private readonly products = injectQuery(() => ({
    queryKey: ["admin", "count", "products"],
    queryFn: () => listByApprovalStatus("PENDING", { size: 1 }),
    enabled: auth.isAdmin(),
  }));
  private readonly sellers = injectQuery(() => ({
    queryKey: ["admin", "count", "sellers"],
    queryFn: () => listSellerApplications("PENDING", 0, 1),
    enabled: auth.isAdmin(),
  }));
  private readonly reported = injectQuery(() => ({
    queryKey: ["admin", "count", "reviews"],
    queryFn: () => listAllReviews({ reported: true, size: 1 }),
    enabled: auth.isAdmin(),
  }));
  protected readonly toReview = computed(() => this.products.data()?.totalElements);

  protected readonly groups = computed(() => {
    const admin = auth.isAdmin();
    const shop = [
      { to: "/admin", label: "Dashboard", icon: LucideLayoutGrid, count: undefined as number | undefined },
      // Orders cover the products of all sellers, so only admins see them.
      ...(admin ? [{ to: "/admin/orders", label: "Orders", icon: LucidePackage, count: this.orders.data()?.totalElements }] : []),
      { to: "/admin/products", label: "Products", icon: LucideTag, count: undefined },
      ...(admin ? [{ to: "/admin/users", label: "Customers", icon: LucideUserRound, count: undefined }] : []),
      { to: "/admin/inventory", label: "Inventory", icon: LucideBoxes, count: undefined },
    ];
    const grow = [
      { to: "/admin/discounts", label: "Discounts", icon: LucidePercent, count: undefined },
      { to: "/admin/analytics", label: "Analytics", icon: LucideChartNoAxesColumn, count: undefined },
      { to: "/admin/reviews", label: "Reviews", icon: LucideStar, count: this.reported.data()?.total },
    ];
    const manage = [
      {
        to: "/admin/seller-applications",
        label: "Seller applications",
        icon: LucideUserRoundCheck,
        count: this.sellers.data()?.totalElements,
      },
      { to: "/admin/product-approvals", label: "Product approvals", icon: LucideClipboardCheck, count: this.toReview() },
    ];
    return [{ title: "", items: shop }, ...(admin ? [{ title: "Grow", items: grow }, { title: "Manage", items: manage }] : [])];
  });
}
