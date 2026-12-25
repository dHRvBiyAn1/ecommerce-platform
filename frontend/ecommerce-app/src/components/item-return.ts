import { Component, computed, input, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideCheck, LucideClock, LucideStar, LucideUndo2, LucideX } from "@lucide/angular";
import { requestReturn } from "@/api/orders";
import type { Order, OrderItem } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { ReturnAnswer } from "@/components/return-answer";
import { injectChange } from "@/lib/change";
import { returnUntil } from "@/lib/returns";
import { formatDate, formatDay, formatMoney } from "@/lib/utils";
import { auth } from "@/stores/auth";

/** One delivered item: how its return stands, and what the customer or, on the admin page, the admin can do. */
@Component({
  selector: "app-item-return",
  imports: [Dialog, Field, LucideCheck, LucideClock, LucideStar, LucideUndo2, LucideX, ReturnAnswer, RouterLink],
  host: { class: "block text-sm" },
  template: `
    @switch (item().returnStatus) {
      @case ("REQUESTED") {
        <div class="mt-3 rounded-xl bg-orange-500/10 px-4 py-3">
          <p class="flex items-center gap-2 font-medium text-orange-700 dark:text-orange-300">
            <svg lucideClock class="size-4 shrink-0"></svg> Return asked
          </p>
          @if (admin()) {
            <p class="mt-1 break-words">“{{ item().returnReason }}”</p>
            <p class="text-muted-foreground">Accepting sends {{ refund() }} back to the customer.</p>
            <app-return-answer class="mt-3" [order]="order()" [item]="item()" />
          } @else {
            <p class="mt-1">We check it first. Then we send {{ refund() }} back to you.</p>
            <p class="break-words text-muted-foreground">Your reason: {{ item().returnReason }}</p>
          }
        </div>
      }
      @case ("APPROVED") {
        <div class="mt-3 rounded-xl bg-emerald-500/10 px-4 py-3">
          <p class="flex items-center gap-2 font-medium text-emerald-700 dark:text-emerald-300">
            <svg lucideCheck class="size-4 shrink-0"></svg> Returned
          </p>
          @if (admin()) {
            <p class="mt-1">{{ refund() }} goes back to the customer.</p>
            <p class="break-words text-muted-foreground">Reason: {{ item().returnReason }}</p>
          } @else {
            <p class="mt-1">We are sending {{ refund() }} back. It usually arrives in 5 to 10 working days.</p>
          }
        </div>
      }
      @case ("REJECTED") {
        <div class="mt-3 rounded-xl bg-red-500/10 px-4 py-3">
          <p class="flex items-center gap-2 font-medium text-red-700 dark:text-red-300">
            <svg lucideX class="size-4 shrink-0"></svg> Return refused
          </p>
          <p class="mt-1 break-words">{{ admin() ? "Your answer: " : "" }}{{ item().returnAnswer }}</p>
        </div>
      }
    }
    @if (mine()) {
      <div class="mt-3 flex flex-wrap gap-2">
        @if (possible()) {
          <button type="button" class="btn btn-outline btn-sm max-sm:flex-1" (click)="asking.set(true)">
            <svg lucideUndo2></svg> Return item
          </button>
        }
        <a [routerLink]="['/products', item().productId]" class="btn btn-secondary btn-sm max-sm:flex-1">
          <svg lucideStar></svg> Write a review
        </a>
      </div>
      @if (!item().returnStatus && until(); as last) {
        <p class="mt-2 text-muted-foreground">
          @if (over()) {
            The 7 return days ended on {{ formatDay(last.toISOString()) }}.
          } @else if (possible()) {
            You can return it until <span class="font-medium text-foreground">{{ formatDate(last) }}</span
            >.
          }
        </p>
      }
    }

    <dialog appDialog class="dialog" aria-label="Return item" [(open)]="asking">
      <h2 class="pr-6 text-lg font-semibold">Return {{ item().productName ?? item().sku ?? "this item" }}?</h2>
      <p class="text-sm text-muted-foreground">
        You return all {{ item().quantity }} of this item. We check each return first. Then you get back what you paid for
        it, without the delivery cost.
      </p>
      <app-field class="py-2" label="Why do you return it?">
        <textarea
          class="textarea"
          rows="3"
          maxlength="500"
          [value]="reason()"
          (input)="reason.set($any($event.target).value)"
        ></textarea>
      </app-field>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn btn-outline" (click)="asking.set(false)">Keep item</button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="ask.isPending() || !reason().trim()"
          (click)="ask.mutate(reason())"
        >
          Ask for return
        </button>
      </div>
    </dialog>
  `,
})
export class ItemReturn {
  readonly order = input.required<Order>();
  readonly item = input.required<OrderItem>();
  /** On the admin page: answer returns instead of asking for them. */
  readonly admin = input(false);
  protected readonly formatDate = formatDate;
  protected readonly formatDay = formatDay;
  protected readonly asking = signal(false);
  protected readonly reason = signal("");
  protected readonly refund = computed(() => formatMoney(this.item().refundAmount, this.order().currency));
  protected readonly mine = computed(() => !this.admin() && !auth.isAdmin() && auth.owns(this.order().userId));
  protected readonly until = computed(() => returnUntil(this.order()));
  protected readonly over = computed(() => (this.until()?.getTime() ?? Infinity) <= Date.now());
  protected readonly possible = computed(
    () =>
      !this.item().returnStatus &&
      !!this.until() &&
      !this.over() &&
      ["COMPLETED", "PARTIALLY_REFUNDED"].includes(this.order().paymentStatus ?? ""),
  );

  protected readonly ask = injectChange({
    send: (reason: string) => requestReturn(this.order().id, this.item().productId, reason),
    done: () => "We got your return request",
    failed: "Failed to ask for the return",
    reload: [["my-orders"], ["order"]],
    then: () => this.asking.set(false),
  });
}
