import { Component, input, output } from "@angular/core";
import { Dialog } from "@/components/dialog";

/** Asks before something that cannot be undone. Open while `about` has a text. */
@Component({
  selector: "app-confirm-dialog",
  imports: [Dialog],
  template: `
    <dialog appDialog class="dialog" [attr.aria-label]="heading()" [open]="!!about()" (openChange)="$event || closed.emit()">
      <h2 class="pr-6 text-lg font-semibold">{{ heading() }}</h2>
      <p class="text-sm text-muted-foreground">{{ about() }}</p>
      <div class="flex justify-end gap-2">
        <button type="button" class="btn btn-outline" (click)="closed.emit()">Cancel</button>
        <button type="button" class="btn btn-destructive" [disabled]="saving()" (click)="confirmed.emit()">{{ action() }}</button>
      </div>
    </dialog>
  `,
})
export class ConfirmDialog {
  readonly heading = input.required<string>();
  readonly about = input<string>();
  readonly action = input("Delete");
  readonly saving = input(false);
  readonly closed = output();
  readonly confirmed = output();
}
