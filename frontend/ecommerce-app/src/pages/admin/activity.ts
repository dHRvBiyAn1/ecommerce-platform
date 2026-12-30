import { CdkScrollable } from "@angular/cdk/scrolling";
import { Component, computed } from "@angular/core";
import { injectInfiniteQuery } from "@tanstack/angular-query";
import { type Activity, NEWEST, readActivity } from "@/api/activity";
import { AdminHeader } from "@/components/admin-header";
import { FIXED_ROWS, FIXED_TABLE } from "@/components/data-table";
import { OrderListSkeleton } from "@/components/order-skeleton";
import { Spinner } from "@/components/spinner";
import { injectSellers } from "@/lib/sellers";
import { formatDate } from "@/lib/utils";

/** Who changed what in the management area. Nobody can edit or delete an entry. */
@Component({
  selector: "app-admin-activity",
  imports: [AdminHeader, CdkScrollable, OrderListSkeleton, Spinner],
  template: `
    <app-admin-header title="Activity log" />
    @if (result.isPending()) {
      <app-order-list-skeleton />
    } @else if (!result.data()) {
      <div class="card p-10 text-center text-sm">
        <p role="alert">The activity log did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
      </div>
    } @else {
      @if (missing()) {
        <div class="card mb-4 flex flex-wrap items-center gap-3 p-4 text-sm">
          <p role="alert" class="mr-auto">Entries about {{ missing() }} are missing. That part of the shop does not answer.</p>
          <button type="button" class="btn btn-outline btn-sm" [disabled]="result.isFetching()" (click)="result.refetch()">Try again</button>
        </div>
      }
      <section [class]="fixedTable" aria-label="Activity log">
        <div cdkScrollable [class]="fixedRows" tabindex="0" role="region" aria-label="Rows">
          <ul aria-label="Entries">
            @for (entry of entries(); track entry.source + entry.id) {
              <li class="grid gap-x-4 gap-y-0.5 border-b px-4 py-3 text-sm last:border-0 md:grid-cols-[11rem_1fr_16rem]">
                <time class="text-xs text-muted-foreground md:pt-0.5" [attr.datetime]="entry.at">{{ formatDate(entry.at) }}</time>
                <div class="min-w-0 break-words">
                  <p>
                    <span class="font-medium">{{ entry.action }}</span>&ngsp;<span class="text-muted-foreground">·</span> {{ subject(entry) }}
                  </p>
                  @if (entry.details) {
                    <p class="text-xs text-muted-foreground">{{ entry.details }}</p>
                  }
                </div>
                <p class="min-w-0 break-words text-xs text-muted-foreground md:pt-0.5 md:text-right">
                  <span class="sr-only">by </span>{{ entry.actor }}
                </p>
              </li>
            }
          </ul>
          @if (!entries().length) {
            <p class="p-10 text-center text-sm">No entries yet.</p>
          }
          @if (result.hasNextPage()) {
            <div class="p-4 text-center">
              @if (result.isFetchNextPageError()) {
                <p role="alert" class="mb-2 text-sm">The older entries did not load.</p>
              }
              <button type="button" class="btn btn-outline btn-sm" [disabled]="result.isFetching()" (click)="result.fetchNextPage()">
                @if (result.isFetchingNextPage()) {
                  <app-spinner />
                }
                Show older entries
              </button>
            </div>
          }
        </div>
      </section>
    }
  `,
})
export class AdminActivityPage {
  protected readonly formatDate = formatDate;
  protected readonly fixedTable = FIXED_TABLE;
  protected readonly fixedRows = FIXED_ROWS;
  protected readonly result = injectInfiniteQuery(() => ({
    queryKey: ["admin", "activity"],
    queryFn: ({ pageParam }) => readActivity(pageParam),
    initialPageParam: NEWEST,
    getNextPageParam: (page) => page.older,
    staleTime: 0,
  }));
  protected readonly entries = computed(() => this.result.data()?.pages.flatMap((page) => page.entries) ?? []);
  protected readonly missing = computed(() => [...new Set(this.result.data()?.pages.flatMap((page) => page.missing))].join(" and "));

  /** An entry about a payout knows only the id of the seller. */
  private readonly sellers = injectSellers(() => [...new Set(this.entries().filter(isPayout).map((entry) => entry.subject))]);
  protected subject(entry: Activity) {
    return (isPayout(entry) && this.sellers.names().get(entry.subject)) || entry.subject;
  }
}

const isPayout = (entry: Activity) => entry.action.startsWith("Payout");
