import { Component, computed, input, signal } from "@angular/core";
import { answerReturn, requestReturn } from "@/api/orders";
import type { Order, OrderItem } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { RejectDialog } from "@/components/reject-dialog";
import { injectChange } from "@/lib/change";
import { formatMoney, toDate } from "@/lib/utils";
import { auth } from "@/stores/auth";

const RETURN_DAYS = 7; // order-service checks it too

/** The return of one item: the customer asks for it, an admin answers, and both see how it stands. */
@Component({
  selector: "app-item-return",
  imports: [Dialog, Field, RejectDialog],
  host: { class: "block text-sm" },
  template: `
    @switch (item().returnStatus) {
      @case ("REQUESTED") {
        <p class="text-muted-foreground">Return asked for: {{ item().returnReason }}</p>
        @if (isAdmin()) {
          <div class="mt-2 flex flex-wrap gap-2">
            <button type="button" class="btn btn-primary btn-sm" (click)="accepting.set(true)">Accept return</button>
            <button type="button" class="btn btn-outline btn-sm" (click)="refusing.set(true)">Refuse</button>
          </div>
        } @else {
          <p class="text-muted-foreground">We check it and then send {{ refund() }} back.</p>
        }
      }
      @case ("APPROVED") {
        <p class="text-muted-foreground">
          Return accepted. {{ refund() }} goes back to the customer, usually in 5 to 10 working days.
        </p>
      }
      @case ("REJECTED") {
        <p class="text-muted-foreground">Return not accepted: {{ item().returnAnswer }}</p>
      }
      @default {
        @if (possible()) {
          <button type="button" class="underline underline-offset-4" (click)="asking.set(true)">Return this item</button>
        }
      }
    }

    <dialog appDialog class="dialog" aria-label="Return item" [(open)]="asking">
      <h2 class="pr-6 text-lg font-semibold">Return {{ name() }}?</h2>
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

    <dialog appDialog class="dialog" aria-label="Accept return" [(open)]="accepting">
      <h2 class="pr-6 text-lg font-semibold">Accept the return of {{ name() }}?</h2>
      <p class="text-sm text-muted-foreground">
        The customer gets {{ refund() }} back. You cannot undo this. The stock does not change: add the item in Inventory if
        you can sell it again.
      </p>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn btn-outline" (click)="accepting.set(false)">Not yet</button>
        <button
          type="button"
          class="btn btn-primary"
          [disabled]="answer.isPending()"
          (click)="answer.mutate({ approved: true })"
        >
          Yes, refund {{ refund() }}
        </button>
      </div>
    </dialog>
    <app-reject-dialog
      heading="Refuse the return"
      [about]="refusing() ? name() : undefined"
      label="Reason"
      placeholder="The customer can read this."
      [saving]="answer.isPending()"
      (closed)="refusing.set(false)"
      (rejected)="answer.mutate({ approved: false, reason: $event })"
    />
  `,
})
export class ItemReturn {
  readonly order = input.required<Order>();
  readonly item = input.required<OrderItem>();
  protected readonly isAdmin = auth.isAdmin;
  protected readonly asking = signal(false);
  protected readonly accepting = signal(false);
  protected readonly refusing = signal(false);
  protected readonly reason = signal("");
  protected readonly name = computed(() => this.item().productName ?? this.item().sku ?? "this item");
  protected readonly refund = computed(() => formatMoney(this.item().refundAmount, this.order().currency));
  protected readonly possible = computed(() => {
    const { status, deliveredAt, userId } = this.order();
    if (status !== "DELIVERED" || !deliveredAt || !auth.owns(userId)) return false;
    return Date.now() - toDate(deliveredAt).getTime() < RETURN_DAYS * 86_400_000;
  });

  protected readonly ask = injectChange({
    send: (reason: string) => requestReturn(this.order().id, this.item().productId, reason),
    done: () => "We got your return request",
    failed: "Failed to ask for the return",
    reload: [["my-orders"], ["order"]],
    then: () => this.asking.set(false),
  });
  protected readonly answer = injectChange({
    send: (answer: { approved: boolean; reason?: string }) => answerReturn(this.order().id, this.item().productId, answer),
    done: () => "Answer saved",
    failed: "Failed to save the answer",
    reload: [["admin"], ["order"]],
    then: () => {
      this.accepting.set(false);
      this.refusing.set(false);
    },
  });
}
