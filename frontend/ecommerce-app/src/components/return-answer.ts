import { Component, computed, input, signal } from "@angular/core";
import { answerReturn } from "@/api/orders";
import type { Order, OrderItem } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { RejectDialog } from "@/components/reject-dialog";
import { injectChange } from "@/lib/change";
import { formatMoney } from "@/lib/utils";

/** The buttons an admin answers a return with. Both ask before they do it. */
@Component({
  selector: "app-return-answer",
  imports: [Dialog, RejectDialog],
  host: { class: "flex flex-wrap gap-2" },
  template: `
    <button type="button" class="btn btn-primary btn-sm max-sm:flex-1" (click)="accepting.set(true)">Accept return</button>
    <button type="button" class="btn btn-outline btn-sm text-foreground max-sm:flex-1" (click)="refusing.set(true)">Refuse</button>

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
export class ReturnAnswer {
  readonly order = input.required<Order>();
  readonly item = input.required<OrderItem>();
  protected readonly accepting = signal(false);
  protected readonly refusing = signal(false);
  protected readonly name = computed(() => this.item().productName ?? this.item().sku ?? "this item");
  protected readonly refund = computed(() => formatMoney(this.item().refundAmount, this.order().currency));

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
