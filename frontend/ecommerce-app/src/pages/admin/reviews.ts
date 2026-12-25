import { Component, computed, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { type AdminReview, clearReports, listAllReviews, removeReview } from "@/api/reviews";
import { AdminHeader } from "@/components/admin-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Stars } from "@/components/stars";
import { injectChange } from "@/lib/change";
import { ago } from "@/lib/utils";

@Component({
  selector: "app-admin-reviews",
  imports: [AdminHeader, ConfirmDialog, RouterLink, Stars],
  template: `
    <app-admin-header title="Reviews" />
    <div class="mb-4 flex gap-1.5" role="group" aria-label="Which reviews">
      <button type="button" class="chip" [attr.aria-pressed]="reported()" (click)="reported.set(true)">Reported</button>
      <button type="button" class="chip" [attr.aria-pressed]="!reported()" (click)="reported.set(false)">All</button>
    </div>
    @if (result.isLoading()) {
      <p class="sr-only" role="status">Loading…</p>
      <div class="grid gap-3">
        @for (_ of [1, 2, 3, 4]; track $index) {
          <div class="card flex flex-wrap items-start gap-4 p-5">
            <div class="flex-1 basis-80 space-y-3">
              <div class="skeleton h-4 w-1/2"></div>
              <div class="skeleton h-4 w-full"></div>
              <div class="skeleton h-3 w-1/3"></div>
            </div>
            <div class="skeleton h-9 w-20 rounded-full"></div>
          </div>
        }
      </div>
    } @else if (result.isError()) {
      <div class="card p-10 text-center text-sm">
        <p>The reviews did not load.</p>
        <button type="button" class="btn btn-outline btn-sm mt-3" (click)="result.refetch()">Try again</button>
      </div>
    } @else {
      <ul class="stagger grid gap-3">
        @for (r of rows(); track r.review.id) {
          <li class="card flex flex-wrap items-start gap-4 p-5">
            <div class="min-w-0 flex-1 basis-80">
              <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <app-stars [rating]="r.review.rating" />
                <span class="sr-only">{{ r.review.rating }} of 5 stars</span>
                <b class="font-semibold">{{ r.review.title }}</b>
                @if (r.reports) {
                  <span class="badge badge-warning">Reported by {{ r.reports }}</span>
                }
              </p>
              <p class="mt-2 whitespace-pre-line break-words text-sm">{{ r.review.text }}</p>
              <p class="mt-2 text-xs text-muted-foreground">
                <a [routerLink]="['/admin/users', r.userId]" class="underline underline-offset-2">{{ r.review.authorName }}</a> on
                <a [routerLink]="['/products', r.productId]" class="underline underline-offset-2">{{ r.productName ?? "a deleted product" }}</a>
                · {{ ago(r.review.createdAt) }}
              </p>
            </div>
            <div class="flex gap-2">
              @if (r.reports) {
                <button type="button" class="btn btn-outline btn-sm" [disabled]="keep.isPending()" (click)="keep.mutate(r.review.id)">Keep</button>
              }
              <button type="button" class="btn btn-outline btn-sm text-destructive" (click)="removing.set(r)">Remove</button>
            </div>
          </li>
        } @empty {
          <li class="card p-10 text-center text-sm text-muted-foreground">
            {{ reported() ? "Nobody reported a review." : "No reviews yet." }}
          </li>
        }
      </ul>
      @if (rows().length < result.data()!.total) {
        <button type="button" class="btn btn-outline mx-auto mt-4 flex" [disabled]="size() >= most" (click)="size.set(most)">Show more</button>
      }
    }
    <app-confirm-dialog
      heading="Remove this review?"
      [about]="removing() ? '“' + removing()!.review.title + '” by ' + removing()!.review.authorName + '. You cannot undo this.' : undefined"
      action="Remove"
      [saving]="remove.isPending()"
      (closed)="removing.set(null)"
      (confirmed)="remove.mutate(removing()!.review.id)"
    />
  `,
})
export class AdminReviewsPage {
  protected readonly ago = ago;
  protected readonly most = 100;
  protected readonly reported = signal(true);
  // shortcut: shows 100 reviews at most, add pages when there are more to go through
  protected readonly size = signal(25);
  protected readonly removing = signal<AdminReview | null>(null);

  protected readonly result = injectQuery(() => {
    const query = { reported: this.reported(), size: this.size() };
    return { queryKey: ["admin", "reviews", query], queryFn: () => listAllReviews(query) };
  });
  protected readonly rows = computed(() => this.result.data()?.content ?? []);

  protected readonly keep = injectChange({
    send: clearReports,
    done: () => "The review stays",
    failed: "Failed",
    reload: [["admin"]],
  });
  protected readonly remove = injectChange({
    send: removeReview,
    done: () => "Review removed",
    failed: "Failed",
    reload: [["admin"], ["product"], ["products"], ["reviews"]],
    then: () => this.removing.set(null),
  });
}
