import { Component, computed } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
  LucideArrowUpRight,
  LucideBox,
  LucideChevronRight,
  LucideCircleCheck,
  LucideDynamicIcon,
  LucidePackage,
  LucideShoppingBag,
  LucideTrendingUp,
} from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getLowStock } from "@/api/inventory";
import { listMyOrders } from "@/api/orders";
import { listProducts, myProducts } from "@/api/products";
import { Spinner } from "@/components/spinner";
import { formatDate, formatMoney } from "@/lib/utils";
import { auth } from "@/stores/auth";

@Component({
  selector: "app-admin-dashboard",
  imports: [LucideArrowUpRight, LucideChevronRight, LucideCircleCheck, LucideDynamicIcon, RouterLink, Spinner],
  template: `
    <div class="space-y-10">
      <header>
        <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Console</p>
        <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight">
          Hello, {{ auth.user()?.displayName ?? "there" }}
        </h1>
        <p class="mt-1 text-sm text-muted-foreground">
          Today's overview of {{ auth.isAdmin() ? "the platform" : "your store" }}.
        </p>
      </header>

      <section class="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        @for (box of numbers(); track box.label) {
          <a
            [routerLink]="box.link"
            class="card flex items-start justify-between p-5 transition-colors hover:border-accent"
          >
            <div>
              <div class="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                <svg [lucideIcon]="box.icon" class="h-3.5 w-3.5"></svg>
                {{ box.label }}
              </div>
              <p
                class="mt-3 font-display text-3xl font-semibold tracking-tight"
                [class.text-amber-600]="box.warning"
              >
                {{ box.value }}
              </p>
            </div>
            @if (box.link) {
              <svg lucideChevronRight class="h-4 w-4 text-muted-foreground"></svg>
            }
          </a>
        }
      </section>

      <section class="grid gap-6 lg:grid-cols-2">
        <div class="card p-6">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="font-display text-lg font-semibold tracking-tight">Recent products</h2>
            <a
              routerLink="/admin/products"
              class="inline-flex items-center text-xs text-muted-foreground hover:text-accent"
              >View all <svg lucideArrowUpRight class="h-3 w-3"></svg
            ></a>
          </div>
          @if (products.isLoading()) {
            <app-spinner />
          } @else {
            <ul class="divide-y">
              @for (p of products.data()?.content; track p.id) {
                <li class="flex items-center justify-between py-3">
                  <div class="min-w-0">
                    <a [routerLink]="['/admin/products', p.id]" class="truncate font-medium hover:text-accent">{{
                      p.name
                    }}</a>
                    <div class="mt-0.5 text-xs text-muted-foreground">
                      SKU {{ p.sku }} · stock {{ p.stockQuantity }}
                    </div>
                  </div>
                  <span class="font-mono text-sm">{{ formatMoney(p.price) }}</span>
                </li>
              } @empty {
                <li class="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  <svg lucideCircleCheck class="mx-auto h-6 w-6"></svg>
                  <p class="mt-2">No products yet</p>
                  <a
                    routerLink="/admin/products/new"
                    class="mt-3 inline-block text-accent underline-offset-4 hover:underline"
                    >Add product</a
                  >
                </li>
              }
            </ul>
          }
        </div>

        <div class="card p-6">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="font-display text-lg font-semibold tracking-tight">Latest orders</h2>
            <a
              routerLink="/admin/orders"
              class="inline-flex items-center text-xs text-muted-foreground hover:text-accent"
              >View all <svg lucideArrowUpRight class="h-3 w-3"></svg
            ></a>
          </div>
          @if (orders.isLoading()) {
            <app-spinner />
          } @else {
            <ul class="divide-y">
              @for (o of orders.data()?.content; track o.id) {
                <li class="flex items-center justify-between py-3">
                  <div>
                    <a [routerLink]="['/account/orders', o.id]" class="font-medium hover:text-accent">{{
                      o.orderNumber
                    }}</a>
                    <div class="mt-0.5 text-xs text-muted-foreground">
                      {{ formatDate(o.createdAt) }} · {{ o.items.length }}
                      {{ o.items.length === 1 ? "item" : "items" }}
                    </div>
                  </div>
                  <span class="font-mono text-sm">{{ formatMoney(o.totalAmount, o.currency) }}</span>
                </li>
              } @empty {
                <li class="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                  <svg lucideCircleCheck class="mx-auto h-6 w-6"></svg>
                  <p class="mt-2">No orders yet</p>
                </li>
              }
            </ul>
          }
        </div>
      </section>
    </div>
  `,
})
export class AdminDashboardPage {
  protected readonly auth = auth;
  protected readonly formatDate = formatDate;
  protected readonly formatMoney = formatMoney;

  protected readonly products = injectQuery(() => ({
    queryKey: ["admin", "products", auth.isAdmin() ? "all" : "mine"],
    queryFn: () => (auth.isAdmin() ? listProducts({ size: 5 }) : myProducts({ size: 5 })),
  }));
  protected readonly orders = injectQuery(() => ({
    queryKey: ["admin", "orders"],
    queryFn: () => listMyOrders(0, 5),
  }));
  private readonly lowStock = injectQuery(() => ({
    queryKey: ["admin", "low-stock"],
    queryFn: getLowStock,
    enabled: auth.isAdmin(),
  }));

  protected readonly numbers = computed(() => [
    {
      icon: LucidePackage,
      label: "Active products",
      value: this.products.data()?.totalElements ?? "—",
      link: "/admin/products",
    },
    {
      icon: LucideShoppingBag,
      label: "Recent orders",
      value: this.orders.data()?.totalElements ?? "—",
      link: "/admin/orders",
    },
    {
      icon: LucideBox,
      label: "Low stock",
      value: this.lowStock.data()?.length ?? (auth.isAdmin() ? "—" : 0),
      warning: Boolean(this.lowStock.data()?.length),
      link: "/admin/inventory",
    },
    { icon: LucideTrendingUp, label: "Revenue (30d)", value: "—", link: null },
  ]);
}
