import { Component, input, linkedSignal, output } from "@angular/core";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { Spinner } from "@/components/spinner";

/** Asks an admin for the reason of a rejection. Open while `about` has a text. */
@Component({
  selector: "app-reject-dialog",
  imports: [Dialog, Field, Spinner],
  template: `
    <dialog
      appDialog
      class="dialog"
      [attr.aria-label]="heading()"
      [open]="!!about()"
      (openChange)="$event || closed.emit()"
    >
      @if (about()) {
        <div class="space-y-1.5">
          <h2 class="font-display text-lg font-semibold leading-none tracking-tight">{{ heading() }}</h2>
          <p class="text-sm text-muted-foreground">{{ about() }}</p>
        </div>
        <app-field class="py-2" [label]="label()">
          <textarea
            class="textarea"
            rows="4"
            [placeholder]="placeholder()"
            [value]="reason()"
            (input)="reason.set($any($event.target).value)"
          ></textarea>
        </app-field>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" class="btn btn-ghost" [disabled]="saving()" (click)="closed.emit()">Cancel</button>
          <button
            type="button"
            class="btn btn-destructive"
            [disabled]="saving() || reason().trim().length < 3"
            (click)="rejected.emit(reason())"
          >
            @if (saving()) {
              <app-spinner />
            } @else {
              Reject
            }
          </button>
        </div>
      }
    </dialog>
  `,
})
export class RejectDialog {
  readonly heading = input.required<string>();
  readonly about = input<string>();
  readonly label = input.required<string>();
  readonly placeholder = input.required<string>();
  readonly saving = input(false);
  readonly closed = output();
  readonly rejected = output<string>();

  protected readonly reason = linkedSignal({ source: this.about, computation: () => "" });
}
