import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideDownload, LucideMail, LucideX } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { listAdminUsers } from "@/api/admin";
import type { CustomerTotals, UserProfile } from "@/api/types";
import { AdminHeader } from "@/components/admin-header";
import { CustomerMenu } from "@/components/customer-menu";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { PageSpinner } from "@/components/spinner";
import { StatCard } from "@/components/stat-card";
import { downloadCsv } from "@/lib/csv";
import { SEGMENTS, type Segment, injectSubscribers, injectTotals, lookOf, placeOf, segmentsOf } from "@/lib/customers";
import { ago, formatMoney, initials, statusLabel, tileFor } from "@/lib/utils";

interface Customer {
  user: UserProfile;
  totals?: CustomerTotals;
  segments: Segment[];
  place: string;
  subscribed: boolean;
}

@Component({
  selector: "app-admin-users",
  imports: [
    AdminHeader,
    CustomerMenu,
    DataTable,
    LucideDownload,
    LucideMail,
    LucideX,
    PageSpinner,
    RouterLink,
    StatCard,
    TableRow,
  ],
  template: `
    <app-admin-header title="Customers">
      <button type="button" class="btn btn-outline btn-sm" [disabled]="!shown().length" (click)="export(shown())">
        <svg lucideDownload></svg> Export
      </button>
    </app-admin-header>

    @if (result.isLoading()) {
      <app-page-spinner />
    } @else if (result.isError()) {
      <div class="card p-10 text-center text-sm">
        <p>The customers did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
      </div>
    } @else {
      @let n = numbers();
      <div class="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
        <app-stat-card label="Total customers" [value]="result.data()!.totalElements" [hint]="count()['New'] + ' new in 30 days'" />
        <app-stat-card label="Returning rate" [value]="n.returning" hint="of buyers ordered again" />
        <app-stat-card label="Avg. lifetime value" [value]="n.lifetime" hint="spent per buyer" />
        <app-stat-card label="At risk" [value]="count()['At risk']" hint="no order in 90 days" />
      </div>

      <app-data-table
        class="mt-4"
        [columns]="columns"
        [searchBy]="text"
        [rowId]="id"
        [(picked)]="picked"
        searchPlaceholder="Search customers"
        emptyText="No customer matches."
      >
        <div class="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label="Segment">
          @for (s of filters; track s.name) {
            <button type="button" class="chip" [title]="s.meaning" [attr.aria-pressed]="segment() === s.name" (click)="segment.set(s.name)">
              {{ s.name }} <span class="tabular-nums opacity-60">{{ count()[s.name] }}</span>
            </button>
          }
        </div>
        <ng-template [appRow]="shown()" let-c>
          <td>
            <a [routerLink]="['/admin/users', c.user.id]" class="group flex items-center gap-3">
              <span
                class="grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-[#0C0F19]"
                [style.background-image]="tileFor(c.user.id)"
                >{{ initials(c.user.displayName ?? c.user.email) }}</span
              >
              <span class="min-w-0">
                <span class="flex items-center gap-1.5 font-medium">
                  <span class="truncate group-hover:underline">{{ c.user.displayName ?? c.user.email }}</span>
                  @for (role of staff(c.user); track role) {
                    <span class="badge badge-outline px-1.5 text-[10px]">{{ role }}</span>
                  }
                  @if (!c.user.active) {
                    <span class="badge badge-secondary px-1.5 text-[10px]">Disabled</span>
                  }
                </span>
                <span class="block max-w-44 truncate text-xs text-muted-foreground sm:max-w-none">{{ c.user.email }}</span>
              </span>
            </a>
          </td>
          <td class="whitespace-nowrap max-md:hidden">{{ c.place || "—" }}</td>
          <td class="text-right tabular-nums max-md:hidden">{{ c.totals?.orders ?? 0 }}</td>
          <td class="text-right font-medium tabular-nums">{{ formatMoney(c.totals?.spent ?? 0) }}</td>
          <td class="whitespace-nowrap max-md:hidden">{{ ago(c.totals?.lastOrderAt) }}</td>
          <td class="max-md:hidden">
            <span class="flex gap-1">
              @for (s of c.segments; track s) {
                <span class="badge" [class]="lookOf(s)">{{ s }}</span>
              }
            </span>
          </td>
          <td class="max-md:hidden">
            <span class="badge badge-secondary">{{ c.subscribed ? "Subscribed" : "Not subscribed" }}</span>
          </td>
          <td class="w-12"><app-customer-menu [user]="c.user" /></td>
        </ng-template>
      </app-data-table>

      @if (picked().size) {
        <div class="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex justify-center px-4 lg:bottom-6 lg:pl-60">
          <div
            class="pointer-events-auto flex items-center gap-2 rounded-full bg-[#0C0F19] py-2 pl-4 pr-2 text-sm text-white shadow-2xl ring-1 ring-white/10 duration-300 animate-in fade-in slide-in-from-bottom-8"
          >
            <span class="mr-1 whitespace-nowrap font-medium" role="status">{{ picked().size }} selected</span>
            <a class="btn btn-accent btn-sm" [href]="mail()"><svg lucideMail></svg> Email</a>
            <button type="button" class="btn btn-sm bg-white/10 hover:bg-white/20" (click)="export(pickedRows())">
              <svg lucideDownload></svg> Export
            </button>
            <button type="button" class="grid size-8 place-items-center rounded-full hover:bg-white/10" aria-label="Clear selection" (click)="picked.set(none)">
              <svg lucideX class="size-4"></svg>
            </button>
          </div>
        </div>
      }
    }
  `,
})
export class AdminUsersPage {
  protected readonly ago = ago;
  protected readonly formatMoney = formatMoney;
  protected readonly initials = initials;
  protected readonly lookOf = lookOf;
  protected readonly tileFor = tileFor;
  protected readonly none: ReadonlySet<string> = new Set();
  protected readonly id = (c: Customer) => c.user.id;
  protected readonly text = ({ user, place }: Customer) => [user.displayName, user.email, place].filter(Boolean).join(" ");
  protected readonly staff = (user: UserProfile) =>
    user.roles.filter((r) => r !== "ROLE_CUSTOMER").map((r) => statusLabel(r.replace(/^ROLE_/, "")));
  protected readonly filters = [{ name: "All" as const, meaning: "" }, ...SEGMENTS];
  protected readonly columns: Column<Customer>[] = [
    { label: "Customer", value: (c) => c.user.displayName ?? c.user.email },
    { label: "Location", value: (c) => c.place, wide: true },
    { label: "Orders", value: (c) => c.totals?.orders ?? 0, right: true, wide: true },
    { label: "Total spent", value: (c) => c.totals?.spent ?? 0, right: true },
    { label: "Last order", value: (c) => c.totals?.lastOrderAt, wide: true },
    { label: "Segments", wide: true },
    { label: "Email status", value: (c) => c.subscribed, wide: true },
    { label: "" },
  ];

  // shortcut: the first 200 accounts, let the server search and page when there are more
  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "users"],
    queryFn: () => listAdminUsers(0, 200),
  }));
  private readonly totals = injectTotals();
  private readonly subscribers = injectSubscribers();

  protected readonly segment = signal<Segment | "All">("All");
  protected readonly picked = signal<ReadonlySet<string>>(new Set());

  private readonly customers = computed<Customer[]>(() => {
    const totals = new Map(this.totals.data()?.map((t) => [t.userId, t]));
    const emails = new Set(this.subscribers.data()?.map((s) => s.email));
    return (this.result.data()?.content ?? []).map((user) => ({
      user,
      totals: totals.get(user.id),
      segments: segmentsOf(user, totals.get(user.id)),
      place: placeOf(user),
      subscribed: emails.has(user.email.toLowerCase()),
    }));
  });
  private only(segment: Segment | "All") {
    return this.customers().filter((c) => segment === "All" || c.segments.includes(segment));
  }
  protected readonly shown = computed(() => this.only(this.segment()));
  protected readonly count = computed(
    () => Object.fromEntries(this.filters.map(({ name }) => [name, this.only(name).length])) as Record<Segment | "All", number>,
  );
  protected readonly numbers = computed(() => {
    const buyers = this.totals.data() ?? [];
    if (!buyers.length) return { returning: "—", lifetime: "—" };
    return {
      returning: `${Math.round((100 * buyers.filter((b) => b.orders > 1).length) / buyers.length)}%`,
      lifetime: formatMoney(Math.round(buyers.reduce((sum, b) => sum + b.spent, 0) / buyers.length)),
    };
  });

  protected readonly pickedRows = computed(() => this.customers().filter((c) => this.picked().has(c.user.id)));
  /** In bcc: customers must not see each other. */
  protected readonly mail = computed(() => `mailto:?bcc=${this.pickedRows().map((c) => encodeURIComponent(c.user.email)).join(",")}`);

  protected export(rows: Customer[]) {
    downloadCsv("customers.csv", [
      ["name", "email", "location", "orders", "spent", "last order", "segments", "newsletter"],
      ...rows.map(({ user, totals, segments, place, subscribed }) => [
        user.displayName ?? "",
        user.email,
        place,
        totals?.orders ?? 0,
        totals?.spent ?? 0,
        totals?.lastOrderAt ?? "",
        segments.join(" "),
        subscribed ? "yes" : "no",
      ]),
    ]);
  }
}
