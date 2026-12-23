import { Component, ElementRef, effect, inject, model } from "@angular/core";
import { LucideX } from "@lucide/angular";

/** The browser's own modal dialog. Use class "dialog" for a centred box or "sheet" for a side panel. */
@Component({
  selector: "dialog[appDialog]",
  imports: [LucideX],
  host: {
    "(close)": "open.set(false)",
    // A handler that returns false would block the press for everything inside the dialog.
    "(pointerdown)": "open.set(open() && $event.target !== el)",
  },
  template: `
    <div>
      <ng-content />
      <button
        type="button"
        class="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring"
        (click)="open.set(false)"
      >
        <svg lucideX class="h-4 w-4"></svg>
        <span class="sr-only">Close</span>
      </button>
    </div>
  `,
})
export class Dialog {
  readonly open = model(false);
  protected readonly el = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;

  constructor() {
    effect(() => {
      if (this.open() && !this.el.open) this.el.showModal();
      else if (!this.open()) this.el.close();
    });
  }
}
