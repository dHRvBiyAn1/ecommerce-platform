import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { CdkScrollable } from "@angular/cdk/scrolling";
import { NgTemplateOutlet } from "@angular/common";
import { Component, ElementRef, computed, effect, input, linkedSignal, signal, viewChild } from "@angular/core";
import { RouterLink } from "@angular/router";
import {
  LucideArchive,
  LucideArchiveRestore,
  LucideChevronDown,
  LucideCircleX,
  LucideDownload,
  LucideEllipsis,
  LucideLayers,
  LucideLayoutGrid,
  LucideList,
  LucidePencil,
  LucidePlus,
  LucideSearch,
  LucideTag,
  LucideTriangleAlert,
  LucideUpload,
  LucideX,
} from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { listAdminUsers } from "@/api/admin";
import { getProductSales } from "@/api/orders";
import { listByApprovalStatus, listCategories, myProducts, setProductActive } from "@/api/products";
import { listSellerApplications } from "@/api/seller";
import type { Product } from "@/api/types";
import { AdminHeader } from "@/components/admin-header";
import { FIXED_FOOT, FIXED_HEAD, FIXED_ROWS, FIXED_TABLE, backToTop } from "@/components/data-table";
import { FilterSelect } from "@/components/filter-select";
import { ImportProducts } from "@/components/import-products";
import { Pages } from "@/components/pages";
import { ProductArt } from "@/components/product-art";
import { injectChange } from "@/lib/change";
import { downloadCsv } from "@/lib/csv";
import { formatMoney } from "@/lib/utils";
import { auth } from "@/stores/auth";

const LOW_STOCK = 5;
const PAGE_SIZE = 10;
const DAYS = 30;
/** The seller of what the shop itself sells. */
const OWN = "Étoile (own product)";

type Tab = "All" | "Active" | "Draft" | "Archived";

const tabOf = (p: Product): Tab =>
  !p.active ? "Archived" : p.approvalStatus && p.approvalStatus !== "APPROVED" ? "Draft" : "Active";
const stockOf = (p: Product) => (p.stockQuantity <= 0 ? "Out of stock" : p.stockQuantity <= LOW_STOCK ? "Low stock" : "In stock");

export function statusOf(p: Product) {
  if (!p.active) return { text: "Archived", look: "badge-secondary" };
  if (p.approvalStatus === "PENDING") return { text: "In review", look: "badge-info" };
  if (p.approvalStatus === "REJECTED") return { text: "Rejected", look: "badge-destructive" };
  if (p.stockQuantity <= 0) return { text: "Out of stock", look: "badge-destructive" };
  if (p.stockQuantity <= LOW_STOCK) return { text: "Low stock", look: "badge-warning" };
  return { text: "Active", look: "badge-success" };
}

/** Six points of five days each, for a line in a box of 56 by 20. */
export function trend(daily: number[]) {
  const size = Math.ceil(daily.length / 6);
  const sums = Array.from({ length: 6 }, (_, i) => daily.slice(i * size, (i + 1) * size).reduce((a, b) => a + b, 0));
  const top = Math.max(...sums, 1);
  return {
    points: sums.map((sum, i) => `${2 + i * 10.4},${18 - (16 * sum) / top}`).join(" "),
    falling: sums[5] < sums[0],
  };
}

@Component({
  selector: "app-admin-products",
  imports: [
    AdminHeader,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    CdkScrollable,
    FilterSelect,
    ImportProducts,
    LucideArchive,
    LucideArchiveRestore,
    LucideChevronDown,
    LucideCircleX,
    LucideDownload,
    LucideEllipsis,
    LucideLayers,
    LucideLayoutGrid,
    LucideList,
    LucidePencil,
    LucidePlus,
    LucideSearch,
    LucideTag,
    LucideTriangleAlert,
    LucideUpload,
    LucideX,
    NgTemplateOutlet,
    Pages,
    ProductArt,
    RouterLink,
  ],
  template: `
    <app-admin-header title="Products">
      <button type="button" class="btn btn-outline btn-sm hidden sm:inline-flex" (click)="importOpen.set(true)">
        <svg lucideUpload></svg> Import
      </button>
      <button type="button" class="btn btn-outline btn-sm hidden sm:inline-flex" [disabled]="!found().length" (click)="exportCsv()">
        <svg lucideDownload></svg> Export
      </button>
      <a routerLink="/admin/products/new" class="btn btn-primary btn-sm"><svg lucidePlus></svg> Add product</a>
    </app-admin-header>
    <app-import-products [categories]="categories.data() ?? []" [(open)]="importOpen" />

    <ng-template #stock let-p>
      <span
        class="block text-xs"
        [class]="p.stockQuantity <= 0 ? 'text-destructive' : p.stockQuantity <= lowStock ? 'text-orange-600 dark:text-orange-400' : ''"
        >{{ p.stockQuantity }} in stock</span
      >
      <span class="mt-1.5 block h-0.5 overflow-hidden rounded bg-border">
        <span
          class="block h-full origin-left animate-stretch rounded"
          [class]="p.stockQuantity <= 0 ? 'bg-destructive' : p.stockQuantity <= lowStock ? 'bg-orange-500' : 'bg-primary'"
          [style.width.%]="stockShare(p)"
        ></span>
      </span>
    </ng-template>

    <ng-template #seller let-p>
      @if (p.sellerId) {
        <a [routerLink]="['/admin/users', p.sellerId]" class="block truncate text-xs hover:underline" [title]="sellerOf(p)" [attr.aria-label]="'Seller: ' + sellerOf(p)">{{ sellerOf(p) }}</a>
      }
    </ng-template>

    <ng-template #rowMenu let-p>
      <button
        type="button"
        class="btn btn-ghost size-8 p-0 text-muted-foreground"
        [attr.aria-label]="'Actions for ' + p.name"
        [cdkMenuTriggerFor]="actions"
        [cdkMenuTriggerData]="{ $implicit: p }"
      >
        <svg lucideEllipsis></svg>
      </button>
    </ng-template>
    <ng-template #actions let-p>
      <div cdkMenu class="menu w-44">
        <a cdkMenuItem class="menu-item" [routerLink]="['/admin/products', p.id]"><svg lucidePencil class="size-4"></svg> Edit</a>
        <button type="button" cdkMenuItem class="menu-item" (cdkMenuItemTriggered)="change.mutate({ rows: [p], active: !p.active })">
          @if (p.active) {
            <svg lucideArchive class="size-4"></svg> Archive
          } @else {
            <svg lucideArchiveRestore class="size-4"></svg> Restore
          }
        </button>
      </div>
    </ng-template>

    <div class="stagger grid grid-cols-2 gap-3 xl:grid-cols-4 [@media(min-width:768px)_and_(max-height:639px)]:order-last [@media(min-width:768px)_and_(max-height:639px)]:mt-4">
      <div class="card flex items-center gap-3 p-4">
        <span class="hidden size-9 shrink-0 place-items-center rounded-lg bg-secondary sm:grid"><svg lucideTag class="size-4"></svg></span>
        <span class="min-w-0 text-xs text-muted-foreground">
          Active products
          <span class="block truncate"><b class="text-lg font-semibold tabular-nums text-foreground">{{ counts().Active }}</b> of {{ counts().All }} total</span>
        </span>
      </div>
      <div class="card flex items-center gap-3 p-4">
        <span class="hidden size-9 shrink-0 place-items-center rounded-lg bg-secondary sm:grid"><svg lucideLayers class="size-4"></svg></span>
        <span class="min-w-0 text-xs text-muted-foreground">
          Inventory value
          <span class="block truncate"><b class="text-lg font-semibold tabular-nums text-foreground">{{ formatMoney(value()) }}</b></span>
        </span>
      </div>
      <button type="button" class="card flex items-center gap-3 p-4 text-left transition-colors hover:border-foreground/30" (click)="showStock('Low stock')">
        <span class="hidden size-9 shrink-0 place-items-center rounded-lg bg-orange-500/10 text-orange-600 sm:grid"
          ><svg lucideTriangleAlert class="size-4"></svg
        ></span>
        <span class="min-w-0 text-xs text-muted-foreground">
          Low stock
          <span class="block truncate"><b class="text-lg font-semibold tabular-nums text-foreground">{{ low() }}</b> with {{ lowStock }} or fewer</span>
        </span>
      </button>
      <button type="button" class="card flex items-center gap-3 p-4 text-left transition-colors hover:border-foreground/30" (click)="showStock('Out of stock')">
        <span class="hidden size-9 shrink-0 place-items-center rounded-lg bg-red-500/10 text-red-600 sm:grid"
          ><svg lucideCircleX class="size-4"></svg
        ></span>
        <span class="min-w-0 text-xs text-muted-foreground">
          Out of stock
          <span class="block truncate"
            ><b class="text-lg font-semibold tabular-nums text-foreground">{{ out().length }}</b>
            @if (losing(); as loss) {
              losing ~{{ formatMoney(loss) }} / day
            }
          </span>
        </span>
      </button>
    </div>

    <section class="mt-4 scroll-mt-20" [class]="fixedTable" [attr.aria-busy]="result.isFetching()">
      <div class="flex shrink-0 items-center justify-between gap-3 border-b px-4 pt-2">
        <div class="-mb-px flex gap-5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Status">
          @for (t of tabs; track t) {
            <button
              type="button"
              class="flex shrink-0 items-center gap-2 border-b-2 border-transparent py-3 text-sm text-muted-foreground transition-colors hover:text-foreground aria-pressed:border-primary aria-pressed:font-medium aria-pressed:text-foreground"
              [attr.aria-pressed]="tab() === t"
              (click)="tab.set(t)"
            >
              {{ t }} <span class="rounded-full bg-secondary px-1.5 text-[11px] tabular-nums">{{ counts()[t] }}</span>
            </button>
          }
        </div>
        <div class="hidden rounded-full bg-secondary p-1 md:flex" role="group" aria-label="View">
          @for (v of [false, true]; track v) {
            <button
              type="button"
              class="grid size-7 place-items-center rounded-full text-muted-foreground transition-colors aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
              [attr.aria-label]="v ? 'Grid' : 'List'"
              [attr.aria-pressed]="grid() === v"
              (click)="grid.set(v)"
            >
              @if (v) {
                <svg lucideLayoutGrid class="size-4"></svg>
              } @else {
                <svg lucideList class="size-4"></svg>
              }
            </button>
          }
        </div>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-2 p-4">
        <label class="relative w-full sm:w-60">
          <svg lucideSearch class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"></svg>
          <input
            class="input h-9 border-transparent bg-secondary pl-9"
            [placeholder]="searchFor"
            [attr.aria-label]="searchFor"
            [value]="search()"
            (input)="search.set($any($event.target).value)"
          />
        </label>
        @for (f of filters; track f.label) {
          @if (f.options().length) {
            <app-filter-select [label]="f.label" [options]="f.options()" [(value)]="f.value" />
          }
        }
        @if (filtered()) {
          <button type="button" class="text-xs text-muted-foreground underline underline-offset-2" (click)="clearFilters()">Clear</button>
        }
        <label class="relative inline-flex items-center text-xs text-muted-foreground sm:ml-auto">
          Sort:
          <select
            class="cursor-pointer appearance-none bg-transparent py-2 pl-1 pr-5 font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            (change)="sort.set($any($event.target).value)"
          >
            @for (s of sorts(); track s) {
              <option [value]="s" [selected]="s === sort()">{{ s }}</option>
            }
          </select>
          <svg lucideChevronDown class="pointer-events-none absolute right-0 size-3"></svg>
        </label>
      </div>

      @if (result.isPending()) {
        <div class="space-y-2 p-4 pt-0 md:min-h-0 md:overflow-hidden">
          @for (row of [1, 2, 3, 4, 5, 6]; track row) {
            <div class="skeleton h-12"></div>
          }
        </div>
      } @else if (result.isError()) {
        <div class="p-10 text-center text-sm">
          <p>The products did not load.</p>
          <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
        </div>
      } @else if (!found().length) {
        <div class="p-10 text-center text-sm">
          @if (all().length) {
            <p>No product matches.</p>
            <button type="button" class="btn btn-outline btn-sm mt-3" (click)="clearFilters(); tab.set('All')">Show all</button>
          } @else {
            <p>No products yet.</p>
            <a routerLink="/admin/products/new" class="btn btn-primary btn-sm mt-3">Add your first product</a>
          }
        </div>
      } @else {
        <div #rows cdkScrollable [class]="fixedRows" [class.pb-20]="picked().size" [class.scroll-pb-20]="picked().size" tabindex="0" role="region" aria-label="Rows">
          @if (!grid()) {
            <table class="w-full text-sm max-md:hidden">
              <thead [class]="fixedHead">
                <tr class="[&>th]:px-3 [&>th]:py-2.5 [&>th]:font-medium">
                  <th class="w-10 !pl-4">
                    <input
                      type="checkbox"
                      class="check"
                      aria-label="Select all on this page"
                      [checked]="pageSelected()"
                      (change)="selectPage()"
                    />
                  </th>
                  <th>Product</th>
                  @if (auth.isAdmin()) {
                    <th>Seller</th>
                  }
                  <th>Status</th>
                  <th>Inventory</th>
                  <th>Category</th>
                  <th class="text-right">Price</th>
                  @if (sales.data()) {
                    <th>Sold · 30d</th>
                    <th class="max-xl:hidden">Trend</th>
                  }
                  <th class="w-12"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody class="stagger">
                @for (p of visible(); track p.id) {
                  @let s = status(p);
                  <tr class="pick-row border-b last:border-0 [&>td]:px-3 [&>td]:py-2.5" [attr.aria-selected]="picked().has(p.id)">
                    <td class="!pl-4">
                      <input type="checkbox" class="check" [attr.aria-label]="'Select ' + p.name" [checked]="picked().has(p.id)" (change)="pick(p.id)" />
                    </td>
                    <td>
                      <a [routerLink]="['/admin/products', p.id]" class="group flex min-w-52 items-center gap-3">
                        <app-product-art [seed]="p.sku || p.id" [category]="p.categoryId" [imageUrl]="p.imageUrls?.[0]" class="size-10 shrink-0 !rounded-lg" />
                        <span class="min-w-0">
                          <span class="block truncate font-medium group-hover:underline">{{ p.name }}</span>
                          <span class="block text-xs text-muted-foreground">SKU {{ p.sku }}</span>
                        </span>
                      </a>
                    </td>
                    @if (auth.isAdmin()) {
                      <td class="max-w-40"><ng-container [ngTemplateOutlet]="seller" [ngTemplateOutletContext]="{ $implicit: p }" /></td>
                    }
                    <td><span class="badge" [class]="s.look">{{ s.text }}</span></td>
                    <td class="min-w-28"><ng-container [ngTemplateOutlet]="stock" [ngTemplateOutletContext]="{ $implicit: p }" /></td>
                    <td class="whitespace-nowrap">{{ categoryNames().get(p.categoryId) ?? "—" }}</td>
                    <td class="text-right font-medium tabular-nums">{{ formatMoney(p.price) }}</td>
                    @if (sales.data()) {
                      @let sale = soldOf().get(p.id);
                      <td class="whitespace-nowrap tabular-nums">{{ sale?.sold ?? 0 }} sold</td>
                      <td class="max-xl:hidden">
                        @let line = trendOf(sale?.daily);
                        <svg
                          viewBox="0 0 56 20"
                          class="h-5 w-14"
                          [class]="line.falling ? 'text-destructive' : sale ? '' : 'text-foreground/25'"
                          fill="none"
                          stroke="currentColor"
                          stroke-width="1.5"
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          aria-hidden="true"
                        >
                          <polyline class="animate-draw" [attr.points]="line.points" pathLength="1" stroke-dasharray="1" />
                        </svg>
                      </td>
                    }
                    <td><ng-container [ngTemplateOutlet]="rowMenu" [ngTemplateOutletContext]="{ $implicit: p }" /></td>
                  </tr>
                }
              </tbody>
            </table>
          }

          <ul class="stagger border-t md:grid-cols-2 md:gap-3 md:p-4 2xl:grid-cols-3" [class]="grid() ? 'md:grid' : 'md:hidden'">
            @for (p of visible(); track p.id) {
              @let s = status(p);
              <li class="pick-row flex items-center gap-3 border-b p-3 last:border-0 md:rounded-xl md:border md:last:border" [attr.aria-selected]="picked().has(p.id)">
                <input type="checkbox" class="check" [attr.aria-label]="'Select ' + p.name" [checked]="picked().has(p.id)" (change)="pick(p.id)" />
                <app-product-art [seed]="p.sku || p.id" [category]="p.categoryId" [imageUrl]="p.imageUrls?.[0]" class="size-12 shrink-0 !rounded-lg" />
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <a [routerLink]="['/admin/products', p.id]" class="flex-1 truncate text-sm font-medium hover:underline">{{ p.name }}</a>
                    <span class="badge" [class]="s.look">{{ s.text }}</span>
                  </div>
                  @if (auth.isAdmin()) {
                    <ng-container [ngTemplateOutlet]="seller" [ngTemplateOutletContext]="{ $implicit: p }" />
                  }
                  <div class="mt-1 flex items-start gap-2">
                    <span class="text-xs font-medium tabular-nums">{{ formatMoney(p.price) }}</span>
                    <span class="flex-1"><ng-container [ngTemplateOutlet]="stock" [ngTemplateOutletContext]="{ $implicit: p }" /></span>
                  </div>
                </div>
                <ng-container [ngTemplateOutlet]="rowMenu" [ngTemplateOutletContext]="{ $implicit: p }" />
              </li>
            }
          </ul>
        </div>

        <div [class]="fixedFoot">
          @if (picked().size > 0) {
            <div class="pointer-events-none absolute inset-x-0 bottom-full mb-3 flex justify-center px-4">
              <div
                class="pointer-events-auto flex items-center gap-2 rounded-full bg-[#0C0F19] py-2 pl-4 pr-2 text-sm text-white shadow-2xl ring-1 ring-white/10 duration-300 animate-in fade-in slide-in-from-bottom-8"
              >
                <span class="mr-1 whitespace-nowrap font-medium" role="status">{{ picked().size }} selected</span>
                <button type="button" class="btn btn-accent btn-sm" [disabled]="change.isPending()" (click)="change.mutate({ rows: pickedRows(), active: false })">
                  <svg lucideArchive></svg> Archive
                </button>
                <button type="button" class="btn btn-sm bg-white/10 hover:bg-white/20" [disabled]="change.isPending()" (click)="change.mutate({ rows: pickedRows(), active: true })">
                  <svg lucideArchiveRestore></svg> Restore
                </button>
                <button type="button" class="grid size-8 place-items-center rounded-full hover:bg-white/10" aria-label="Clear selection" (click)="picked.set(none)">
                  <svg lucideX class="size-4"></svg>
                </button>
              </div>
            </div>
          }
          <span role="status"
            ><span class="max-sm:hidden">Showing </span>{{ page() * pageSize + 1 }}–{{ page() * pageSize + visible().length }} of {{ found().length }}<span class="max-sm:hidden"> products</span></span
          >
          @if (pages() > 1) {
            <app-pages [page]="page()" [total]="pages()" (go)="page.set($event)" />
          }
        </div>
      }
    </section>
  `,
})
export class AdminProductsPage {
  /** From the address: what the search in the top bar looks for. */
  readonly q = input<string>();

  protected readonly auth = auth;
  protected readonly fixedTable = FIXED_TABLE;
  protected readonly fixedRows = FIXED_ROWS;
  protected readonly fixedHead = FIXED_HEAD;
  protected readonly fixedFoot = FIXED_FOOT;
  private readonly rows = viewChild<ElementRef<HTMLElement>>("rows");
  protected readonly searchFor = auth.isAdmin() ? "Search name, SKU or seller" : "Search name or SKU";
  protected readonly lowStock = LOW_STOCK;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly tabs: Tab[] = ["All", "Active", "Draft", "Archived"];
  protected readonly none: ReadonlySet<string> = new Set();
  protected readonly formatMoney = formatMoney;
  protected readonly status = statusOf;
  protected readonly trendOf = (daily: number[] = []) => trend(daily);
  protected readonly importOpen = signal(false);
  protected readonly grid = signal(false);

  // shortcut: the first 200 of each status, let the server filter and page when a catalog gets bigger
  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "my-products", auth.isAdmin() ? "all" : "mine"],
    queryFn: async () => {
      if (!auth.isAdmin()) return (await myProducts({ size: 200 })).content;
      const statuses = ["APPROVED", "PENDING", "REJECTED"] as const;
      const lists = await Promise.all(statuses.map((status) => listByApprovalStatus(status, { size: 200 })));
      return lists.flatMap((list) => list.content);
    },
  }));
  protected readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));
  // Only admins may see what the whole shop sells.
  protected readonly sales = injectQuery(() => ({
    queryKey: ["admin", "sales", DAYS],
    queryFn: () => getProductSales(DAYS),
    enabled: auth.isAdmin(),
  }));
  // shortcut: names of the first 200 accounts and approved shops, as on their own pages; page when there are more
  private readonly users = injectQuery(() => ({
    queryKey: ["admin", "users"],
    queryFn: () => listAdminUsers(0, 200),
    enabled: auth.isAdmin(),
  }));
  private readonly shops = injectQuery(() => ({
    queryKey: ["admin", "seller-applications", "APPROVED"],
    queryFn: () => listSellerApplications("APPROVED", 0, 200),
    enabled: auth.isAdmin(),
  }));
  private readonly sellers = computed(() => {
    const names = new Map<string, string>();
    const shops = this.shops.data()?.content ?? [];
    for (const s of shops) names.set(s.userId, s.businessName);
    for (const u of this.users.data()?.content ?? []) {
      if (u.roles.includes("ROLE_ADMIN")) names.set(u.id, OWN);
      else if (!names.has(u.id)) names.set(u.id, u.displayName || u.email);
    }
    return names;
  });
  protected sellerOf({ sellerId }: Product) {
    if (!sellerId) return "";
    if (auth.owns(sellerId)) return OWN;
    return this.sellers().get(sellerId) ?? (this.users.isLoading() || this.shops.isLoading() ? "…" : "Unknown seller");
  }
  protected readonly all = computed(() => this.result.data() ?? []);
  protected readonly categoryNames = computed(() => new Map(this.categories.data()?.map((c) => [c.id, c.name])));
  protected readonly soldOf = computed(() => new Map(this.sales.data()?.map((s) => [s.productId, s])));

  // ---- Cards
  protected readonly counts = computed(() => {
    const counts: Record<Tab, number> = { All: this.all().length, Active: 0, Draft: 0, Archived: 0 };
    for (const p of this.all()) counts[tabOf(p)]++;
    return counts;
  });
  private readonly onSale = computed(() => this.all().filter((p) => tabOf(p) === "Active"));
  protected readonly value = computed(() => this.onSale().reduce((sum, p) => sum + p.price * p.stockQuantity, 0));
  protected readonly low = computed(() => this.onSale().filter((p) => stockOf(p) === "Low stock").length);
  protected readonly out = computed(() => this.onSale().filter((p) => stockOf(p) === "Out of stock"));
  /** What the sold-out products brought in on an average day of the last month. */
  protected readonly losing = computed(() =>
    Math.round(this.out().reduce((sum, p) => sum + (p.price * (this.soldOf().get(p.id)?.sold ?? 0)) / DAYS, 0)),
  );

  // ---- Filters
  protected readonly tab = signal<Tab>("All");
  protected readonly search = linkedSignal(() => this.q() ?? "");
  private readonly category = signal("");
  private readonly brand = signal("");
  private readonly stock = signal("");
  private readonly tag = signal("");
  private readonly options = (pickFrom: (p: Product) => string[]) =>
    computed(() => [...new Set(this.all().flatMap(pickFrom))].sort().map((value) => ({ value, label: value })));
  protected readonly filters = [
    {
      label: "Category",
      value: this.category,
      options: computed(() => (this.categories.data() ?? []).map((c) => ({ value: c.id, label: c.name }))),
    },
    { label: "Brand", value: this.brand, options: this.options((p) => (p.attributes?.brand ? [p.attributes.brand] : [])) },
    { label: "Stock status", value: this.stock, options: this.options((p) => [stockOf(p)]) },
    { label: "Tag", value: this.tag, options: this.options((p) => p.attributes?.tags ?? []) },
  ];
  protected readonly filtered = computed(() => this.search() || this.filters.some((f) => f.value()));

  protected readonly sorts = computed(() => auth.isAdmin() ? ["Best selling", "Name", "Price", "Stock", "Seller"] : ["Name", "Price", "Stock"]);
  protected readonly sort = linkedSignal(() => this.sorts()[0]);

  protected readonly found = computed(() => {
    const text = this.search().trim().toLowerCase();
    const tab = this.tab();
    const rows = this.all().filter(
      (p) =>
        (tab === "All" || tabOf(p) === tab) &&
        (!text || `${p.name} ${p.sku} ${auth.isAdmin() ? this.sellerOf(p) : ""}`.toLowerCase().includes(text)) &&
        (!this.category() || p.categoryId === this.category()) &&
        (!this.brand() || p.attributes?.brand === this.brand()) &&
        (!this.stock() || stockOf(p) === this.stock()) &&
        (!this.tag() || p.attributes?.tags?.includes(this.tag())),
    );
    const sold = (p: Product) => this.soldOf().get(p.id)?.sold ?? 0;
    const byName = (a: Product, b: Product) => a.name.localeCompare(b.name);
    const order: Record<string, (a: Product, b: Product) => number> = {
      "Best selling": (a, b) => sold(b) - sold(a) || byName(a, b),
      Name: byName,
      Price: (a, b) => b.price - a.price,
      Stock: (a, b) => a.stockQuantity - b.stockQuantity,
      Seller: (a, b) => this.sellerOf(a).localeCompare(this.sellerOf(b)) || byName(a, b),
    };
    return rows.sort(order[this.sort()]);
  });
  protected readonly pages = computed(() => Math.ceil(this.found().length / PAGE_SIZE));
  protected readonly page = linkedSignal<number, number>({
    source: this.pages,
    computation: (pages, previous) => Math.min(previous?.value ?? 0, Math.max(0, pages - 1)),
  });
  protected readonly visible = computed(() => this.found().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE));
  private readonly mostStock = computed(() => Math.max(1, ...this.all().map((p) => p.stockQuantity)));

  // ---- Ticked rows
  protected readonly picked = signal(this.none);
  protected readonly pickedRows = computed(() => this.all().filter((p) => this.picked().has(p.id)));
  protected readonly pageSelected = computed(() => this.visible().every((p) => this.picked().has(p.id)));

  protected readonly change = injectChange({
    send: async ({ rows, active }: { rows: Product[]; active: boolean }) => {
      let failed = 0;
      let error: unknown;
      for (const p of rows.filter((row) => row.active !== active)) {
        await setProductActive(p.id, active).catch((err) => {
          failed++;
          error = err;
        });
      }
      if (failed === rows.length) throw error;
      return `${rows.length - failed} ${active ? "restored" : "archived"}${failed ? `, ${failed} failed` : ""}`;
    },
    done: (text) => text,
    failed: "Could not change the products",
    reload: [["admin", "my-products"]],
    then: () => this.picked.set(this.none),
  });

  constructor() {
    effect(() => {
      this.page();
      this.search();
      this.sort();
      this.tab();
      const rows = this.rows();
      if (rows) backToTop(rows.nativeElement);
    });
  }

  protected stockShare(p: Product) {
    return p.stockQuantity <= 0 ? 2 : Math.max(4, (100 * p.stockQuantity) / this.mostStock());
  }

  protected showStock(status: string) {
    this.tab.set("Active");
    this.stock.set(this.stock() === status ? "" : status);
  }

  protected clearFilters() {
    this.search.set("");
    for (const f of this.filters) f.value.set("");
  }

  protected pick(id: string) {
    const picked = new Set(this.picked());
    if (!picked.delete(id)) picked.add(id);
    this.picked.set(picked);
  }

  protected selectPage() {
    const picked = new Set(this.picked());
    const remove = this.pageSelected();
    for (const p of this.visible()) {
      if (remove) picked.delete(p.id);
      else picked.add(p.id);
    }
    this.picked.set(picked);
  }

  protected exportCsv() {
    const rows = this.found().map((p) => [
      p.sku,
      p.name,
      p.description,
      this.categoryNames().get(p.categoryId) ?? "",
      p.price,
      p.stockQuantity,
      p.attributes?.brand ?? "",
      statusOf(p).text,
      ...(auth.isAdmin() ? [this.sellerOf(p)] : []),
    ]);
    downloadCsv("products.csv", [["sku", "name", "description", "category", "price", "stock", "brand", "status", ...(auth.isAdmin() ? ["seller"] : [])], ...rows]);
  }
}
