import { Component, computed } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucidePlus } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { getLowStock } from "@/api/inventory";
import { getRevenue, listAllOrders } from "@/api/orders";
import { listProducts, myProducts } from "@/api/products";
import { AdminHeader } from "@/components/admin-header";
import { ProductArt } from "@/components/product-art";
import { RevenueChart, sum } from "@/components/revenue-chart";
import { StatCard, change } from "@/components/stat-card";
import { ago, formatMoney, statusBadge, statusLabel } from "@/lib/utils";
import { statusOf } from "@/pages/admin/products";
import { auth } from "@/stores/auth";

const DAYS = 30;

@Component({
  selector: "app-admin-dashboard",
  imports: [AdminHeader, LucidePlus, ProductArt, RevenueChart, RouterLink, StatCard],
  template: `
    <app-admin-header title="Dashboard">
      <a routerLink="/admin/products/new" class="btn btn-primary btn-sm"><svg lucidePlus></svg> Add product</a>
    </app-admin-header>
    <p class="mb-4 text-2xl font-semibold tracking-tight">Hello, {{ auth.user()?.displayName ?? "there" }}</p>

    <div class="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
      @if (auth.isAdmin()) {
        <app-stat-card label="Revenue · 30 days" [value]="month() ? formatMoney(month()!.revenue) : '—'" [percent]="month()?.revenueChange" [hint]="(month()?.revenueChange ?? null) === null ? 'paid orders' : 'vs before'" [line]="line('revenue')" />
        <app-stat-card label="Orders · 30 days" [value]="month()?.orders ?? '—'" [percent]="month()?.ordersChange" [hint]="(month()?.ordersChange ?? null) === null ? 'paid orders' : 'vs before'" [line]="line('orders')" />
      }
      <app-stat-card [label]="auth.isAdmin() ? 'Products in the shop' : 'My products'" [value]="products.data()?.totalElements ?? '—'" />
      <app-stat-card label="Low stock" [value]="lowStock.data()?.length ?? '—'" hint="products to refill" />
    </div>

    @if (auth.isAdmin() && now().length) {
      <section class="card mt-4 p-5" aria-label="Revenue">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="font-semibold">Revenue</h2>
          <a routerLink="/admin/analytics" class="text-xs font-medium underline underline-offset-4">Analytics</a>
        </div>
        <app-revenue-chart [days]="now()" />
      </section>
    }

    <div class="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      @if (auth.isAdmin()) {
        <section class="card p-5" aria-label="Latest orders">
          <div class="flex items-center justify-between">
            <h2 class="font-semibold">Latest orders</h2>
            <a routerLink="/admin/orders" class="text-xs font-medium underline underline-offset-4">View all</a>
          </div>
          <ul class="mt-2 divide-y text-sm">
            @for (o of orders.data()?.content; track o.id) {
              <li class="flex items-center gap-3 py-3">
                <div class="min-w-0 flex-1">
                  <a [routerLink]="['/account/orders', o.id]" class="font-medium hover:underline">{{ o.orderNumber.replace("ORD-", "#") }}</a>
                  <p class="truncate text-xs text-muted-foreground">{{ o.userEmail }} · {{ ago(o.createdAt) }}</p>
                </div>
                <span class="badge" [class]="statusBadge(o.status)">{{ statusLabel(o.status) }}</span>
                <span class="w-20 text-right font-medium tabular-nums">{{ formatMoney(o.totalAmount, o.currency) }}</span>
              </li>
            } @empty {
              @if (orders.isLoading()) {
                @for (_ of [1, 2, 3, 4, 5]; track $index) {
                  <li class="py-3"><div class="skeleton h-9"></div></li>
                }
              } @else {
                <li class="py-6 text-center text-muted-foreground">No orders yet.</li>
              }
            }
          </ul>
        </section>
      }
      <section class="card p-5" aria-label="Products">
        <div class="flex items-center justify-between">
          <h2 class="font-semibold">Products</h2>
          <a routerLink="/admin/products" class="text-xs font-medium underline underline-offset-4">View all</a>
        </div>
        <ul class="mt-2 divide-y text-sm">
          @for (p of products.data()?.content; track p.id) {
            <li class="flex items-center gap-3 py-2.5">
              <app-product-art [seed]="p.sku" [category]="p.categoryId" [imageUrl]="p.imageUrls?.[0]" class="size-9 shrink-0 !rounded-lg" />
              <div class="min-w-0 flex-1">
                <a [routerLink]="['/admin/products', p.id]" class="block truncate font-medium hover:underline">{{ p.name }}</a>
                <p class="text-xs text-muted-foreground">{{ p.stockQuantity }} in stock</p>
              </div>
              <span class="badge" [class]="status(p).look">{{ status(p).text }}</span>
              <span class="w-20 text-right font-medium tabular-nums">{{ formatMoney(p.price) }}</span>
            </li>
          } @empty {
            @if (products.isLoading()) {
              @for (_ of [1, 2, 3, 4, 5]; track $index) {
                <li class="py-3"><div class="skeleton h-9"></div></li>
              }
            } @else {
              <li class="py-6 text-center text-muted-foreground">No products yet.</li>
            }
          }
        </ul>
      </section>
    </div>
  `,
})
export class AdminDashboardPage {
  protected readonly auth = auth;
  protected readonly ago = ago;
  protected readonly formatMoney = formatMoney;
  protected readonly status = statusOf;
  protected readonly statusBadge = statusBadge;
  protected readonly statusLabel = statusLabel;

  protected readonly products = injectQuery(() => ({
    queryKey: ["admin", "products", auth.isAdmin() ? "all" : "mine"],
    queryFn: () => (auth.isAdmin() ? listProducts({ size: 5 }) : myProducts({ size: 5 })),
  }));
  protected readonly orders = injectQuery(() => ({
    queryKey: ["admin", "orders"],
    queryFn: () => listAllOrders(5),
    enabled: auth.isAdmin(),
  }));
  protected readonly lowStock = injectQuery(() => ({ queryKey: ["admin", "low-stock"], queryFn: getLowStock }));
  /** Two months, to compare the last one with the one before. */
  private readonly revenue = injectQuery(() => ({
    queryKey: ["admin", "revenue", 2 * DAYS],
    queryFn: () => getRevenue(2 * DAYS),
    enabled: auth.isAdmin(),
  }));

  protected readonly now = computed(() => this.revenue.data()?.slice(-DAYS) ?? []);
  protected readonly month = computed(() => {
    const days = this.revenue.data();
    if (!days) return null;
    const before = days.slice(0, -DAYS);
    const [revenue, orders] = [sum(this.now(), "revenue"), sum(this.now(), "orders")];
    return {
      revenue,
      orders,
      revenueChange: change(revenue, sum(before, "revenue")),
      ordersChange: change(orders, sum(before, "orders")),
    };
  });
  /** Five days are one point: single days jump too much for a small line. */
  protected line(field: "revenue" | "orders") {
    return Array.from({ length: this.now().length / 5 }, (_, i) => sum(this.now().slice(i * 5, i * 5 + 5), field));
  }
}
