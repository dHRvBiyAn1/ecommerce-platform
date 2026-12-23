import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { Component, computed, signal } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { LucideEllipsis, LucidePencil, LucidePlus, LucidePower, LucideTrash2 } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { z } from "zod";
import { type Coupon, type CouponRequest, deleteCoupon, listCoupons, saveCoupon } from "@/api/coupons";
import { AdminHeader } from "@/components/admin-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { PageSpinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { formatDate, formatDay, formatMoney, toDate } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";

const money = z.number().positive().nullable();
const count = z.number().int().positive().nullable();
const CouponSchema = z
  .object({
    code: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, "Only letters, digits, - and _"),
    description: z.string().trim(),
    discountType: z.enum(["PERCENT", "FIXED"]),
    discountValue: z.number().positive(),
    maxDiscountAmount: money,
    minOrderAmount: money,
    validFrom: z.string().min(1, "Choose a date"),
    validUntil: z.string().min(1, "Choose a date"),
    usageLimit: count,
    perUserLimit: count,
    active: z.boolean(),
  })
  .refine((c) => c.discountType === "FIXED" || c.discountValue <= 100, { path: ["discountValue"], message: "100% at most" })
  .refine((c) => c.validUntil > c.validFrom, { path: ["validUntil"], message: "Has to be after the start" })
  .refine((c) => new Date(c.validUntil) > new Date(), { path: ["validUntil"], message: "Has to be in the future" });
type Values = z.infer<typeof CouponSchema>;

/** Between the time in the address book of the browser and UTC, which the service works with. */
export const toUtc = (local: string) => new Date(local).toISOString().slice(0, 19);
export const toLocal = (utc: string) => {
  const date = toDate(utc);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

const FILTERS = ["All", "Active", "Scheduled", "Ended", "Off"] as const;

function statusOf(c: Coupon) {
  if (toDate(c.validUntil) < new Date() || (c.usageLimit && c.usageCount >= c.usageLimit)) return "Ended";
  if (!c.active) return "Off";
  return toDate(c.validFrom) > new Date() ? "Scheduled" : "Active";
}
const LOOKS = { Active: "badge-success", Scheduled: "badge-info", Ended: "badge-secondary", Off: "badge-secondary" };

@Component({
  selector: "app-admin-discounts",
  imports: [
    AdminHeader,
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    ConfirmDialog,
    DataTable,
    Dialog,
    Field,
    FormField,
    LucideEllipsis,
    LucidePencil,
    LucidePlus,
    LucidePower,
    LucideTrash2,
    PageSpinner,
    TableRow,
  ],
  template: `
    <app-admin-header title="Discounts">
      <button type="button" class="btn btn-primary btn-sm" (click)="edit()"><svg lucidePlus></svg> Add discount</button>
    </app-admin-header>
    @if (result.isLoading()) {
      <app-page-spinner />
    } @else if (result.isError()) {
      <div class="card p-10 text-center text-sm">
        <p>The discounts did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
      </div>
    } @else {
      <app-data-table
        [columns]="columns"
        [searchBy]="text"
        searchPlaceholder="Search discounts"
        [emptyText]="result.data()?.length ? 'No discount matches.' : 'No discounts yet.'"
      >
        <div class="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" role="group" aria-label="Status">
          @for (f of filters; track f) {
            <button type="button" class="chip" [attr.aria-pressed]="filter() === f" (click)="filter.set(f)">
              {{ f }} <span class="tabular-nums opacity-60">{{ only(f).length }}</span>
            </button>
          }
        </div>
        <ng-template [appRow]="only(filter())" let-c>
          @let status = statusOf(c);
          <td>
            <button type="button" class="group text-left" (click)="edit(c)">
              <span class="block font-medium group-hover:underline">{{ c.code }}</span>
              <span class="block text-xs text-muted-foreground">{{ c.description }}</span>
            </button>
          </td>
          <td>
            {{ valueOf(c) }}
            <span class="badge md:hidden" [class]="looks[status]">{{ status }}</span>
            <span class="block text-xs text-muted-foreground">
              {{ c.minOrderAmount ? "from " + formatMoney(c.minOrderAmount) : "any order" }}{{ c.maxDiscountAmount ? ", up to " + formatMoney(c.maxDiscountAmount) : "" }}
            </span>
          </td>
          <td class="whitespace-nowrap tabular-nums max-md:hidden">{{ c.usageCount }}{{ c.usageLimit ? " of " + c.usageLimit : "" }}</td>
          <td class="whitespace-nowrap max-md:hidden" [title]="formatDate(c.validFrom) + ' – ' + formatDate(c.validUntil)">
            {{ formatDay(c.validFrom) }} – {{ formatDay(c.validUntil) }}
          </td>
          <td class="max-md:hidden"><span class="badge" [class]="looks[status]">{{ status }}</span></td>
          <td class="w-12">
            <button type="button" class="btn btn-ghost size-8 p-0 text-muted-foreground" [attr.aria-label]="'Actions for ' + c.code" [cdkMenuTriggerFor]="actions" [cdkMenuTriggerData]="{ $implicit: c }">
              <svg lucideEllipsis></svg>
            </button>
          </td>
        </ng-template>
      </app-data-table>
    }
    <ng-template #actions let-c>
      <div cdkMenu class="menu w-40">
        <button type="button" cdkMenuItem class="menu-item" (cdkMenuItemTriggered)="edit(c)"><svg lucidePencil class="size-4"></svg> Edit</button>
        @if (statusOf(c) !== "Ended") {
          <button type="button" cdkMenuItem class="menu-item" (cdkMenuItemTriggered)="save.mutate({ id: c.id, coupon: switched(c) })">
            <svg lucidePower class="size-4"></svg> {{ c.active ? "Turn off" : "Turn on" }}
          </button>
        }
        <button type="button" cdkMenuItem class="menu-item text-destructive" (cdkMenuItemTriggered)="deleting.set(c)">
          <svg lucideTrash2 class="size-4"></svg> Delete
        </button>
      </div>
    </ng-template>

    <dialog appDialog class="dialog" [attr.aria-label]="editing()?.id ? 'Edit discount' : 'Add discount'" [open]="!!editing()" (openChange)="$event || editing.set(null)">
      @if (editing(); as current) {
        @let f = form.fields;
        <h2 class="pr-6 text-lg font-semibold">{{ current.id ? "Edit discount" : "Add discount" }}</h2>
        <form class="grid grid-cols-2 gap-4" (submit)="form.submit($event, send)">
          <app-field label="Code" [error]="form.error(f.code)">
            <input class="input uppercase placeholder:normal-case" placeholder="WELCOME10" autocapitalize="characters" [formField]="f.code" />
          </app-field>
          <app-field label="Description" [error]="form.error(f.description)">
            <input class="input" placeholder="10% for new customers" [formField]="f.description" />
          </app-field>
          <app-field label="Type">
            <select class="select" [formField]="f.discountType">
              <option value="PERCENT">Percent</option>
              <option value="FIXED">Fixed amount</option>
            </select>
          </app-field>
          <app-field [label]="form.model().discountType === 'PERCENT' ? 'Percent off' : 'Amount off (₹)'" [error]="form.error(f.discountValue)">
            <input class="input" type="number" step="0.01" [formField]="f.discountValue" />
          </app-field>
          <app-field label="Smallest order (₹)" [error]="form.error(f.minOrderAmount)">
            <input class="input" type="number" step="0.01" placeholder="None" [formField]="f.minOrderAmount" />
          </app-field>
          <app-field label="Highest discount (₹)" [error]="form.error(f.maxDiscountAmount)">
            <input class="input" type="number" step="0.01" placeholder="No limit" [formField]="f.maxDiscountAmount" />
          </app-field>
          <app-field label="Starts" [error]="form.error(f.validFrom)">
            <input class="input" type="datetime-local" [formField]="f.validFrom" />
          </app-field>
          <app-field label="Ends" [error]="form.error(f.validUntil)">
            <input class="input" type="datetime-local" [formField]="f.validUntil" />
          </app-field>
          <app-field label="Uses in total" [error]="form.error(f.usageLimit)">
            <input class="input" type="number" placeholder="No limit" [formField]="f.usageLimit" />
          </app-field>
          <app-field label="Uses per customer" [error]="form.error(f.perUserLimit)">
            <input class="input" type="number" placeholder="No limit" [formField]="f.perUserLimit" />
          </app-field>
          <label class="col-span-2 flex items-center justify-between text-sm font-medium">
            Active <input type="checkbox" class="switch" role="switch" [formField]="f.active" />
          </label>
          <div class="col-span-2 flex justify-end gap-2">
            <button type="button" class="btn btn-outline" (click)="editing.set(null)">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="save.isPending()">Save</button>
          </div>
        </form>
      }
    </dialog>
    <app-confirm-dialog
      heading="Delete this discount?"
      [about]="deleting() ? deleting()!.code + ' stops working at once. You cannot undo this.' : undefined"
      [saving]="remove.isPending()"
      (closed)="deleting.set(null)"
      (confirmed)="remove.mutate(deleting()!.id)"
    />
  `,
})
export class AdminDiscountsPage {
  protected readonly formatDate = formatDate;
  protected readonly formatDay = formatDay;
  protected readonly formatMoney = formatMoney;
  protected readonly statusOf = statusOf;
  protected readonly looks = LOOKS;
  protected readonly filters = FILTERS;
  protected readonly filter = signal<(typeof FILTERS)[number]>("All");
  protected readonly editing = signal<{ id?: string; currency?: string | null } | null>(null);
  protected readonly deleting = signal<Coupon | null>(null);
  protected readonly text = (c: Coupon) => `${c.code} ${c.description ?? ""}`;
  protected readonly valueOf = (c: Coupon) =>
    c.discountType === "PERCENT" ? `${c.discountValue}% off` : `${formatMoney(c.discountValue)} off`;
  protected readonly columns: Column<Coupon>[] = [
    { label: "Code", value: (c) => c.code },
    { label: "Discount" },
    { label: "Used", value: (c) => c.usageCount, wide: true },
    { label: "Valid", value: (c) => c.validUntil, wide: true },
    { label: "Status", wide: true },
    { label: "" },
  ];

  protected readonly result = injectQuery(() => ({ queryKey: ["admin", "coupons"], queryFn: listCoupons }));
  private readonly coupons = computed(() => this.result.data() ?? []);
  protected only(filter: (typeof FILTERS)[number]) {
    return this.coupons().filter((c) => filter === "All" || statusOf(c) === filter);
  }

  protected readonly form = zodForm(CouponSchema, blank());
  protected readonly save = injectChange({
    send: ({ id, coupon }: { id?: string; coupon: CouponRequest }) => saveCoupon(coupon, id),
    done: (c) => `${c.code} saved`,
    failed: "Failed",
    reload: [["admin", "coupons"]],
    then: () => this.editing.set(null),
  });
  protected readonly remove = injectChange({
    send: deleteCoupon,
    done: () => "Discount deleted",
    failed: "Failed",
    reload: [["admin", "coupons"]],
    then: () => this.deleting.set(null),
  });

  protected edit(coupon?: Coupon) {
    this.form.reset(
      coupon
        ? {
            code: coupon.code,
            description: coupon.description ?? "",
            discountType: coupon.discountType,
            discountValue: coupon.discountValue,
            maxDiscountAmount: coupon.maxDiscountAmount ?? null,
            minOrderAmount: coupon.minOrderAmount ?? null,
            validFrom: toLocal(coupon.validFrom),
            validUntil: toLocal(coupon.validUntil),
            usageLimit: coupon.usageLimit ?? null,
            perUserLimit: coupon.perUserLimit ?? null,
            active: coupon.active,
          }
        : blank(),
    );
    this.editing.set(coupon ?? {});
  }

  protected readonly send = (values: Values) => {
    const { id, currency } = this.editing()!;
    const coupon = {
      ...values,
      code: values.code.toUpperCase(),
      currency: currency ?? "INR",
      validFrom: toUtc(values.validFrom),
      validUntil: toUtc(values.validUntil),
    };
    return this.save.mutate({ id, coupon });
  };

  protected switched({ id: _, usageCount: _used, reservedCount: _reserved, ...coupon }: Coupon): CouponRequest {
    return { ...coupon, active: !coupon.active };
  }
}

function blank(): Values {
  const now = Date.now();
  return {
    code: "",
    description: "",
    discountType: "PERCENT",
    discountValue: 10,
    maxDiscountAmount: null,
    minOrderAmount: null,
    validFrom: toLocal(new Date(now).toISOString()),
    validUntil: toLocal(new Date(now + 30 * 86_400_000).toISOString()),
    usageLimit: null,
    perUserLimit: 1,
    active: true,
  };
}
