import { NgTemplateOutlet } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { QueryClient, injectQuery } from "@tanstack/angular-query";
import { type Payout, type SellerBalance, cancelPayout, finishPayout, getPayouts, startPayout } from "@/api/payouts";
import { AdminHeader } from "@/components/admin-header";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { OrderListSkeleton } from "@/components/order-skeleton";
import { PayoutList } from "@/components/payout-list";
import { Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { injectSellers } from "@/lib/sellers";
import { formatDate, formatMoney } from "@/lib/utils";

/** What the shop owes its sellers. The admin starts a payout, sends the money at the bank and saves the reference. */
@Component({
  selector: "app-admin-payouts",
  imports: [AdminHeader, DataTable, Dialog, Field, NgTemplateOutlet, OrderListSkeleton, PayoutList, RouterLink, Spinner, TableRow],
  template: `
    <app-admin-header title="Payouts" />

    <dialog appDialog class="dialog" aria-label="Payout" [open]="!!paying()" (openChange)="$event || paying.set(null)">
      @if (paying(); as pay) {
        <div class="space-y-1.5">
          <h2 class="pr-6 text-lg font-semibold">Pay {{ formatMoney(pay.amount) }} to {{ nameOf(pay.sellerId) }}</h2>
          <p class="text-sm text-muted-foreground">
            Send exactly this amount at your bank. Then save the reference here.
            @if (bankOf(pay.sellerId); as digits) {
              The seller's account ends in {{ digits }}.
            }
          </p>
          <p class="text-sm text-muted-foreground">
            Started {{ formatDate(pay.startedAt) }}. It stays open until you save or cancel it. Cancel only if no money was sent.
          </p>
        </div>
        <form class="space-y-4" (submit)="save($event, pay.id)">
          <app-field label="Bank reference">
            <input
              class="input"
              autocomplete="off"
              maxlength="64"
              placeholder="UTR or transaction number"
              [value]="reference()"
              (input)="reference.set($any($event.target).value)"
            />
          </app-field>
          <div class="flex justify-end gap-2">
            <button type="button" class="btn btn-outline" [disabled]="busy()" (click)="cancel.mutate(pay.id)">Cancel payout</button>
            <button type="submit" class="btn btn-primary" [disabled]="busy() || !reference().trim()">
              @if (finish.isPending()) {
                <app-spinner />
              } @else {
                Save payout
              }
            </button>
          </div>
        </form>
      }
    </dialog>

    <ng-template #tabs>
      <div class="flex gap-1.5" role="group" aria-label="What to show">
        <button type="button" class="chip" [attr.aria-pressed]="!past()" (click)="past.set(false)">Sellers</button>
        <button type="button" class="chip" [attr.aria-pressed]="past()" (click)="past.set(true)">Past payouts</button>
      </div>
    </ng-template>
    @if (result.isLoading() || sellers.loading()) {
      <app-order-list-skeleton />
    } @else if (result.isError() || sellers.failed()) {
      <div class="card p-10 text-center text-sm">
        <p role="alert">The payouts did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="reload()">Try again</button>
      </div>
    } @else if (past()) {
      <app-payout-list [payouts]="result.data()!.payouts" [nameOf]="nameOf">
        <ng-container [ngTemplateOutlet]="tabs" />
      </app-payout-list>
    } @else {
      <app-data-table
        [columns]="columns"
        [searchBy]="text"
        searchPlaceholder="Search seller"
        [emptyText]="balances().length ? 'No seller matches.' : 'No seller has earned money yet.'"
      >
        <ng-container [ngTemplateOutlet]="tabs" />
        <ng-template [appRow]="balances()" let-s>
          <td>
            <a [routerLink]="['/admin/users', s.sellerId]" class="break-words font-medium hover:underline">{{ nameOf(s.sellerId) }}</a>
            <span class="block text-xs text-muted-foreground md:hidden">{{ formatMoney(s.waiting) }} waiting</span>
          </td>
          <td class="text-right tabular-nums max-md:hidden">{{ formatMoney(s.waiting) }}</td>
          <td class="text-right font-medium tabular-nums">{{ formatMoney(s.payable) }}</td>
          <td class="text-right tabular-nums max-md:hidden">{{ formatMoney(s.paid) }}</td>
          <td class="text-right">
            @if (openOf(s.sellerId); as open) {
              <button type="button" class="btn btn-primary btn-sm" [attr.aria-label]="'Finish payout to ' + nameOf(s.sellerId)" (click)="show(open)">
                Finish payout
              </button>
            } @else if (s.payable > 0 && sellers.names().has(s.sellerId)) {
              <button
                type="button"
                class="btn btn-outline btn-sm"
                [attr.aria-label]="'Start payout to ' + nameOf(s.sellerId)"
                [disabled]="start.isPending()"
                (click)="start.mutate(s.sellerId)"
              >
                Start payout
              </button>
            }
          </td>
        </ng-template>
      </app-data-table>
    }
  `,
})
export class AdminPayoutsPage {
  private readonly client = inject(QueryClient);
  protected readonly formatDate = formatDate;
  protected readonly formatMoney = formatMoney;
  protected readonly result = injectQuery(() => ({ queryKey: ["admin", "payouts"], queryFn: getPayouts }));
  protected readonly sellers = injectSellers(() => this.result.data()?.sellers.map((s) => s.sellerId) ?? []);
  protected readonly nameOf = (id: string) => this.sellers.names().get(id) ?? id;
  protected readonly bankOf = (id: string) => this.sellers.shops().find((s) => s.userId === id)?.bankAccountLast4;
  protected readonly text = (s: SellerBalance) => this.nameOf(s.sellerId);
  protected readonly columns: Column<SellerBalance>[] = [
    { label: "Seller", value: this.text },
    { label: "Waiting", value: (s) => s.waiting, right: true, wide: true },
    { label: "Payable", value: (s) => s.payable, right: true },
    { label: "Paid", value: (s) => s.paid, right: true, wide: true },
    { label: "" },
  ];

  /** The shop does not pay itself for its own products. */
  protected readonly balances = computed(() =>
    (this.result.data()?.sellers ?? []).filter((s) => !this.sellers.admins().has(s.sellerId)),
  );
  protected openOf(sellerId: string) {
    return this.result.data()?.open.find((p) => p.sellerId === sellerId);
  }
  protected readonly past = signal(false);

  protected readonly paying = signal<Payout | null>(null);
  protected readonly reference = signal("");
  protected readonly start = injectChange({
    send: (sellerId: string) => this.thenLoad(startPayout(sellerId)),
    done: () => "Payout started",
    failed: "Failed to start the payout",
    then: (payout) => this.show(payout),
  });
  protected readonly finish = injectChange({
    send: ({ id, reference }: { id: string; reference: string }) => this.thenLoad(finishPayout(id, reference)),
    done: () => "Payout saved",
    failed: "Failed to save the payout",
    then: () => this.paying.set(null),
  });
  protected readonly cancel = injectChange({
    send: (id: string) => this.thenLoad(cancelPayout(id)),
    done: () => "Payout cancelled",
    failed: "Failed to cancel the payout",
    then: () => this.paying.set(null),
  });
  protected readonly busy = computed(() => this.finish.isPending() || this.cancel.isPending());

  /** After a refusal too: then another admin was faster, and this page is old. */
  private thenLoad<T>(change: Promise<T>) {
    return change.finally(() => void this.client.invalidateQueries({ queryKey: ["admin", "payouts"] }));
  }

  protected reload() {
    void this.result.refetch();
    this.sellers.reload();
  }

  protected show(payout: Payout) {
    this.reference.set("");
    this.paying.set(payout);
  }

  protected save(event: Event, id: string) {
    event.preventDefault();
    const reference = this.reference().trim();
    if (reference && !this.busy()) this.finish.mutate({ id, reference });
  }
}
