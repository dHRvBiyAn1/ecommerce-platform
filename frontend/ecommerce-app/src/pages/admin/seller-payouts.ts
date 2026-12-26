import { Component } from "@angular/core";
import { injectQuery } from "@tanstack/angular-query";
import { getMyPayouts } from "@/api/payouts";
import { AdminHeader } from "@/components/admin-header";
import { OrderListSkeleton } from "@/components/order-skeleton";
import { PayoutList } from "@/components/payout-list";
import { StatCard } from "@/components/stat-card";
import { formatMoney } from "@/lib/utils";

/** What this seller earned, and what the shop has sent. A seller only reads here. */
@Component({
  selector: "app-seller-payouts",
  imports: [AdminHeader, OrderListSkeleton, PayoutList, StatCard],
  template: `
    <app-admin-header title="Payouts" />
    @if (result.isLoading()) {
      <app-order-list-skeleton />
    } @else if (result.isError()) {
      <div class="card p-10 text-center text-sm">
        <p role="alert">Your payouts did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
      </div>
    } @else if (result.data(); as earned) {
      <p class="mb-4 text-sm text-muted-foreground">The shop keeps 10% of the item price. These amounts are your part.</p>
      <div class="mb-4 grid gap-3 sm:grid-cols-3">
        <app-stat-card label="Waiting" [value]="formatMoney(earned.waiting)" hint="From orders on the way and in their return days." />
        <app-stat-card label="Payable" [value]="formatMoney(earned.payable)" hint="You get this with the next payout." />
        <app-stat-card label="Paid" [value]="formatMoney(earned.paid)" hint="Sent to your bank so far." />
      </div>
      <app-payout-list [payouts]="earned.payouts"><h2 class="text-sm font-semibold">Past payouts</h2></app-payout-list>
    }
  `,
})
export class SellerPayoutsPage {
  protected readonly formatMoney = formatMoney;
  protected readonly result = injectQuery(() => ({ queryKey: ["seller", "payouts"], queryFn: getMyPayouts }));
}
