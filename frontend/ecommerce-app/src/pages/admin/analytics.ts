import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { getProductSales, getRevenue } from "@/api/orders";
import { listByApprovalStatus } from "@/api/products";
import { AdminHeader } from "@/components/admin-header";
import { ProductArt } from "@/components/product-art";
import { RevenueChart, sum } from "@/components/revenue-chart";
import { StatCard, change } from "@/components/stat-card";
import { formatMoney } from "@/lib/utils";

/** The services look back one year at most. */
const MOST_DAYS = 365;

@Component({
  selector: "app-admin-analytics",
  imports: [AdminHeader, ProductArt, RevenueChart, RouterLink, StatCard],
  template: `
    <app-admin-header title="Analytics" />
    <div class="mb-4 flex gap-1.5" role="group" aria-label="Period">
      @for (p of periods; track p.days) {
        <button type="button" class="chip" [attr.aria-pressed]="days() === p.days" (click)="days.set(p.days)">{{ p.label }}</button>
      }
    </div>
    @if (revenue.data()) {
      <div class="stagger grid gap-3 sm:grid-cols-3">
        @for (box of numbers(); track box.label) {
          <app-stat-card [label]="box.label" [value]="box.value" [percent]="box.percent" [hint]="box.percent === null ? '' : 'vs the period before'" />
        }
      </div>
      <section class="card mt-4 p-5" aria-label="Revenue">
        <h2 class="mb-3 font-semibold">Revenue</h2>
        <app-revenue-chart [days]="now()" />
        <p class="mt-4 text-xs text-muted-foreground">Paid orders with tax and delivery. Cancelled orders and returned items do not count.</p>
      </section>
      <section class="card mt-4 p-5" aria-label="Best sellers">
        <h2 class="font-semibold">Best sellers</h2>
        <ol class="mt-3 space-y-4">
          @for (p of best(); track p.id) {
            <li class="flex items-center gap-3 text-sm">
              <app-product-art [seed]="p.product?.sku ?? p.id" [category]="p.product?.categoryId" [imageUrl]="p.product?.imageUrls?.[0]" class="size-10 shrink-0 !rounded-lg" />
              <div class="min-w-0 flex-1">
                <div class="flex justify-between gap-3">
                  <a [routerLink]="['/admin/products', p.id]" class="truncate font-medium hover:underline">{{ p.product?.name ?? "A product that is gone" }}</a>
                  <span class="whitespace-nowrap tabular-nums">{{ p.sold }} sold</span>
                </div>
                <span class="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-secondary">
                  <span class="block h-full origin-left animate-stretch rounded-full bg-primary" [style.width.%]="p.share"></span>
                </span>
              </div>
            </li>
          } @empty {
            <li class="text-sm text-muted-foreground">Nothing was sold in this period.</li>
          }
        </ol>
      </section>
    } @else if (revenue.isError()) {
      <div class="card p-10 text-center text-sm">
        <p>The numbers did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="revenue.refetch()">Try again</button>
      </div>
    } @else {
      <p class="sr-only" role="status">Loading…</p>
      <div class="grid gap-3 sm:grid-cols-3">
        @for (_ of [1, 2, 3]; track $index) {
          <div class="card space-y-2 p-4">
            <div class="skeleton h-3 w-1/3"></div>
            <div class="skeleton h-7 w-1/2"></div>
            <div class="skeleton h-3 w-2/3"></div>
          </div>
        }
      </div>
      <div class="card mt-4 p-5"><div class="skeleton h-64"></div></div>
      <div class="card mt-4 space-y-4 p-5">
        @for (_ of [1, 2, 3, 4]; track $index) {
          <div class="flex items-center gap-3">
            <div class="skeleton size-10 shrink-0"></div>
            <div class="skeleton h-4 flex-1"></div>
          </div>
        }
      </div>
    }
  `,
})
export class AdminAnalyticsPage {
  protected readonly periods = [
    { days: 7, label: "7 days" },
    { days: 30, label: "30 days" },
    { days: 90, label: "90 days" },
    { days: MOST_DAYS, label: "1 year" },
  ];
  protected readonly days = signal(30);

  /** Twice the period, to compare it with the one before. */
  protected readonly revenue = injectQuery(() => {
    const days = Math.min(this.days() * 2, MOST_DAYS);
    return { queryKey: ["admin", "revenue", days], queryFn: () => getRevenue(days) };
  });
  private readonly sales = injectQuery(() => {
    const days = this.days();
    return { queryKey: ["admin", "sales", days], queryFn: () => getProductSales(days) };
  });
  private readonly products = injectQuery(() => ({
    queryKey: ["admin", "approved-products"],
    queryFn: () => listByApprovalStatus("APPROVED", { size: 200 }),
  }));

  protected readonly now = computed(() => (this.revenue.data() ?? []).slice(-this.days()));
  protected readonly numbers = computed(() => {
    const now = totals(this.now());
    const before = totals((this.revenue.data() ?? []).slice(-2 * this.days(), -this.days()));
    return [
      { label: "Revenue", value: formatMoney(now.revenue), percent: change(now.revenue, before.revenue) },
      { label: "Orders", value: now.orders, percent: change(now.orders, before.orders) },
      { label: "Average order", value: now.orders ? formatMoney(Math.round(now.average)) : "—", percent: change(now.average, before.average) },
    ];
  });
  protected readonly best = computed(() => {
    const products = new Map(this.products.data()?.content.map((p) => [p.id, p]));
    const top = [...(this.sales.data() ?? [])].sort((a, b) => b.sold - a.sold).slice(0, 8);
    return top.map(({ productId, sold }) => ({
      id: productId,
      sold,
      share: (100 * sold) / top[0].sold,
      product: products.get(productId),
    }));
  });
}

function totals(days: Parameters<typeof sum>[0]) {
  const revenue = sum(days, "revenue");
  const orders = sum(days, "orders");
  return { revenue, orders, average: orders ? revenue / orders : 0 };
}
