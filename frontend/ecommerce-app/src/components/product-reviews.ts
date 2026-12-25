import { Component, computed, inject, input, linkedSignal, signal } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { LucidePencil, LucideStar } from "@lucide/angular";
import { QueryClient, injectQuery, keepPreviousData } from "@tanstack/angular-query";
import { z } from "zod";
import {
  REVIEW_TOPICS,
  type ReviewRequest,
  type ReviewTopic,
  deleteReview,
  getReviews,
  reportReview,
  saveReview,
  voteReview,
} from "@/api/reviews";
import type { Product } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { Stars } from "@/components/stars";
import { toast } from "@/components/toaster";
import { injectShopping } from "@/lib/shopping";
import { errorMessage, formatDay, initials, tileFor } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import { auth } from "@/stores/auth";

const PAGE = 5;
// shortcut: shows at most 100 reviews, ask for them page by page when a product has more.
const MOST = 100;

const text = (most: number) => z.string().trim().min(1, "Please fill this in").max(most, `At most ${most} characters`);
const ReviewSchema = z.object({
  authorName: text(60),
  rating: z.number().min(1, "Please pick the stars"),
  title: text(120),
  text: text(4000),
  recommend: z.boolean(),
  topics: z.array(z.enum(Object.keys(REVIEW_TOPICS) as [ReviewTopic, ...ReviewTopic[]])),
});

/** Ratings and reviews of a product, and the form to write one. */
@Component({
  selector: "app-product-reviews",
  imports: [Dialog, Field, FormField, LucidePencil, LucideStar, Stars],
  host: { class: "block", id: "reviews" },
  template: `
    <h2 class="text-2xl font-semibold">Reviews</h2>
    @if (reviews.data(); as r) {
      <p class="mt-1 text-sm text-muted-foreground">
        @if (r.count) {
          {{ r.count }} {{ r.count === 1 ? "review" : "reviews" }} from buyers · {{ r.recommendPercent }}% would recommend it
        } @else {
          Written by customers who received the product.
        }
      </p>

      <div class="mt-6 grid items-start gap-6 lg:grid-cols-[17rem_1fr]">
        <div class="rounded-2xl bg-secondary p-6">
          <p class="flex items-baseline gap-2">
            <span class="text-5xl font-semibold tabular-nums tracking-tighter">{{ r.average?.toFixed(1) ?? "–" }}</span>
            <span class="text-sm text-muted-foreground">/ 5</span>
          </p>
          <app-stars class="mt-3" [rating]="r.average ?? 0" />
          <ul class="mt-4 space-y-1" aria-label="Reviews by stars">
            @for (star of [5, 4, 3, 2, 1]; track star) {
              @let share = r.count ? (r.stars[star - 1] / r.count) * 100 : 0;
              <li>
                <button
                  type="button"
                  class="flex w-full items-center gap-2 rounded-md py-1 text-xs tabular-nums disabled:cursor-default aria-pressed:font-semibold"
                  [attr.aria-pressed]="rating() === star"
                  [attr.aria-label]="star + ' stars: ' + r.stars[star - 1] + ' reviews'"
                  [disabled]="!r.stars[star - 1]"
                  (click)="pick(rating() === star ? undefined : star)"
                >
                  <span class="w-2">{{ star }}</span>
                  <svg lucideStar class="size-3 fill-amber-500 text-amber-500"></svg>
                  <span class="h-1.5 flex-1 overflow-hidden rounded-full bg-foreground/10">
                    <span class="block h-full rounded-full bg-primary transition-[width] duration-500" [style.width.%]="share"></span>
                  </span>
                  <span class="w-8 text-right text-muted-foreground">{{ share.toFixed(0) }}%</span>
                </button>
              </li>
            }
          </ul>
          @if (r.canReview) {
            <button type="button" class="btn btn-primary mt-5 w-full" (click)="write()">
              <svg lucidePencil></svg> {{ r.mine ? "Change your review" : "Write a review" }}
            </button>
          } @else if (!auth.isAuthenticated()) {
            <button type="button" class="btn btn-primary mt-5 w-full" (click)="shopping.needsSignIn('Sign in to write a review')">
              <svg lucidePencil></svg> Write a review
            </button>
          } @else {
            <p class="mt-5 text-xs text-muted-foreground">You can write a review when this product was delivered to you.</p>
          }
        </div>

        @if (r.count) {
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <button type="button" class="chip" [attr.aria-pressed]="!rating() && !topic()" (click)="pick()">All</button>
              <button type="button" class="chip" [attr.aria-pressed]="rating() === 5" (click)="pick(5)">5 stars</button>
              @for (t of topics; track t[0]) {
                <button type="button" class="chip" [attr.aria-pressed]="topic() === t[0]" (click)="pick(undefined, t[0])">
                  {{ t[1] }}
                </button>
              }
              <select
                class="select ml-auto h-8 w-auto gap-2 rounded-full border-0 text-xs"
                aria-label="Sort reviews"
                (change)="sort.set($any($event.target).value)"
              >
                <option value="HELPFUL">Most helpful</option>
                <option value="NEWEST">Newest</option>
                <option value="HIGHEST">Highest rating</option>
                <option value="LOWEST">Lowest rating</option>
              </select>
            </div>

            <ul class="mt-4 space-y-3" [class.opacity-60]="reviews.isPlaceholderData()">
              @for (review of r.content; track review.id) {
                <li class="card animate-rise p-5">
                  <div class="flex items-center gap-3">
                    <span
                      class="grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold text-[#0C0F19]"
                      aria-hidden="true"
                      [style.background-image]="tileFor(review.authorName)"
                      >{{ initials(review.authorName) }}</span
                    >
                    <div class="min-w-0">
                      <p class="truncate text-sm font-medium">{{ review.authorName }}</p>
                      <p class="text-xs text-muted-foreground">Verified buyer · {{ day(review.createdAt) }}</p>
                    </div>
                    <span class="sr-only">{{ review.rating }} of 5 stars</span>
                    <app-stars class="ml-auto text-sm" [rating]="review.rating" />
                  </div>
                  <h3 class="mt-3 break-words text-sm font-semibold">{{ review.title }}</h3>
                  <p class="mt-1.5 whitespace-pre-line break-words text-sm text-muted-foreground">{{ review.text }}</p>
                  @if (review.id === r.mine?.id) {
                    <p class="mt-4 flex gap-4 text-xs">
                      <span class="text-muted-foreground">This is your review.</span>
                      <button type="button" class="underline underline-offset-4" (click)="write()">Change</button>
                      <button type="button" class="underline underline-offset-4" (click)="remove()">Remove</button>
                    </p>
                  } @else {
                    <div class="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      Was this helpful?
                      <button
                        type="button"
                        class="chip h-7 text-foreground"
                        [attr.aria-pressed]="review.myVote === true"
                        (click)="vote(review.id, true)"
                      >
                        Yes · {{ review.helpful }}
                      </button>
                      <button
                        type="button"
                        class="chip h-7 text-foreground"
                        [attr.aria-pressed]="review.myVote === false"
                        (click)="vote(review.id, false)"
                      >
                        No · {{ review.notHelpful }}
                      </button>
                      <button type="button" class="ml-auto py-1 hover:text-foreground hover:underline" (click)="report(review.id)">
                        Report
                      </button>
                    </div>
                  }
                </li>
              } @empty {
                <li class="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  No reviews match this filter.
                </li>
              }
            </ul>
            @if (r.matching > size() && size() < most) {
              <button type="button" class="btn btn-outline mt-4" (click)="size.set(size() + page)">Show more reviews</button>
            }
          </div>
        } @else {
          <p class="grid h-full min-h-40 place-items-center rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            No reviews yet. The first one will show up here.
          </p>
        }
      </div>
    } @else if (reviews.isError()) {
      <p class="mt-4 text-sm text-muted-foreground">
        The reviews could not be loaded.
        <button type="button" class="underline underline-offset-4" (click)="reviews.refetch()">Try again</button>
      </p>
    } @else {
      <div aria-hidden="true">
        <div class="skeleton mt-1.5 h-4 w-64"></div>
        <div class="mt-6 grid items-start gap-6 lg:grid-cols-[17rem_1fr]">
          <div class="skeleton h-80 rounded-2xl"></div>
          <div class="space-y-3">
            <div class="skeleton mb-4 h-8 w-2/3 rounded-full"></div>
            <div class="skeleton h-44 rounded-2xl"></div>
            <div class="skeleton h-44 rounded-2xl"></div>
          </div>
        </div>
      </div>
    }

    <dialog appDialog class="dialog" aria-label="Write a review" [(open)]="writing">
      <h2 class="text-lg font-semibold">Your review of {{ product().name }}</h2>
      <form class="space-y-4" novalidate (submit)="save($event)">
        <fieldset>
          <legend class="label mb-2">Rating</legend>
          <div class="flex gap-1">
            @for (star of [1, 2, 3, 4, 5]; track star) {
              <label class="cursor-pointer rounded-md focus-within:ring-2 focus-within:ring-ring">
                <input
                  type="radio"
                  name="rating"
                  class="sr-only"
                  [value]="star"
                  [checked]="form.model().rating === star"
                  (change)="patch({ rating: star })"
                />
                <span class="sr-only">{{ star }} {{ star === 1 ? "star" : "stars" }}</span>
                <svg
                  lucideStar
                  class="size-8 text-amber-500 transition-transform hover:scale-110"
                  [class.fill-amber-500]="star <= form.model().rating"
                ></svg>
              </label>
            }
          </div>
          @if (form.error(form.fields.rating); as error) {
            <p class="mt-1 text-xs text-destructive" role="alert">{{ error }}</p>
          }
        </fieldset>
        <app-field label="Title" [error]="form.error(form.fields.title)">
          <input class="input" [formField]="form.fields.title" />
        </app-field>
        <app-field label="Your review" [error]="form.error(form.fields.text)">
          <textarea class="textarea" [formField]="form.fields.text"></textarea>
        </app-field>
        <fieldset>
          <legend class="label mb-2">What is it about? (optional)</legend>
          <div class="flex flex-wrap gap-2">
            @for (t of topics; track t[0]) {
              <button
                type="button"
                class="chip"
                [attr.aria-pressed]="form.model().topics.includes(t[0])"
                (click)="toggleTopic(t[0])"
              >
                {{ t[1] }}
              </button>
            }
          </div>
        </fieldset>
        <app-field label="Name shown with the review" [error]="form.error(form.fields.authorName)">
          <input class="input" autocomplete="name" [formField]="form.fields.authorName" />
        </app-field>
        <label class="flex items-center gap-3 text-sm">
          <input type="checkbox" class="switch" [formField]="form.fields.recommend" /> I would recommend it
        </label>
        <button type="submit" class="btn btn-primary w-full" [disabled]="form.saving()">Save review</button>
      </form>
    </dialog>
  `,
})
export class ProductReviewsSection {
  private readonly client = inject(QueryClient);
  protected readonly shopping = injectShopping();

  readonly product = input.required<Product>();

  protected readonly auth = auth;
  protected readonly initials = initials;
  protected readonly tileFor = tileFor;
  protected readonly page = PAGE;
  protected readonly most = MOST;
  protected readonly topics = Object.entries(REVIEW_TOPICS) as [ReviewTopic, string][];
  protected readonly writing = signal(false);

  private readonly id = computed(() => this.product().id);
  protected readonly rating = linkedSignal<string, number | undefined>({ source: this.id, computation: () => undefined });
  protected readonly topic = linkedSignal<string, ReviewTopic | undefined>({
    source: this.id,
    computation: () => undefined,
  });
  protected readonly size = linkedSignal({ source: this.id, computation: () => PAGE });
  protected readonly sort = signal("HELPFUL");

  protected readonly reviews = injectQuery(() => {
    const query = { rating: this.rating(), topic: this.topic(), sort: this.sort(), size: this.size() };
    return {
      queryKey: ["reviews", this.id(), auth.user()?.id, query],
      queryFn: () => getReviews(this.id(), query),
      placeholderData: keepPreviousData,
    };
  });

  protected readonly form = zodForm(ReviewSchema, this.blank());

  protected readonly day = formatDay;

  protected pick(rating?: number, topic?: ReviewTopic) {
    this.rating.set(rating);
    this.topic.set(topic);
    this.size.set(PAGE);
  }

  protected write() {
    const mine = this.reviews.data()?.mine;
    // Only the fields of the form: the review also has an id, votes and a date.
    this.form.reset(mine ? ReviewSchema.parse(mine) : this.blank());
    this.writing.set(true);
  }

  protected patch(values: Partial<ReviewRequest>) {
    this.form.model.update((review) => ({ ...review, ...values }));
  }

  protected toggleTopic(topic: ReviewTopic) {
    const { topics } = this.form.model();
    this.patch({ topics: topics.includes(topic) ? topics.filter((t) => t !== topic) : [...topics, topic] });
  }

  protected save(event: Event) {
    return this.form.submit(event, async (review) => {
      if (await this.change(() => saveReview(this.id(), review), "Thank you for your review")) this.writing.set(false);
    });
  }

  protected remove = () => this.change(() => deleteReview(this.id()), "Your review was removed");

  protected vote(reviewId: string, helpful: boolean) {
    if (!this.shopping.needsSignIn("Sign in to rate reviews")) void this.change(() => voteReview(reviewId, helpful));
  }

  protected report(reviewId: string) {
    if (this.shopping.needsSignIn("Sign in to report a review")) return;
    void this.change(() => reportReview(reviewId), "Reported. Thank you.");
  }

  private blank(): ReviewRequest {
    return {
      authorName: auth.user()?.displayName ?? "",
      rating: 0,
      title: "",
      text: "",
      recommend: true,
      topics: [],
    };
  }

  /** Says if it worked. The product is read again too, as it shows the average. */
  private async change(send: () => Promise<void>, done?: string): Promise<boolean> {
    try {
      await send();
      if (done) toast.success(done);
      void this.client.invalidateQueries({ queryKey: ["reviews", this.id()] });
      void this.client.invalidateQueries({ queryKey: ["product", this.id()] });
      return true;
    } catch (err) {
      toast.error(errorMessage(err, "That did not work. Please try again."));
      return false;
    }
  }
}
