import { Component, ElementRef, afterRenderEffect, inject, input } from "@angular/core";

let nextId = 0;

/** Label above a form control, error text under it. */
@Component({
  selector: "app-field",
  host: { class: "block space-y-1.5" },
  template: `
    @if (label()) {
      <label class="label" [for]="id">{{ label() }}</label>
    }
    <ng-content />
    @if (error()) {
      <p class="text-xs text-destructive" [id]="id + '-error'">{{ error() }}</p>
    }
  `,
})
export class Field {
  readonly label = input<string>();
  readonly error = input<string>();
  protected readonly id = `field-${nextId++}`;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect(() => {
      const control = host.querySelector("input, textarea, select");
      const error = Boolean(this.error());
      if (!control) return;
      control.id = this.id;
      control.setAttribute("aria-invalid", String(error));
      if (error) control.setAttribute("aria-describedby", `${this.id}-error`);
      else control.removeAttribute("aria-describedby");
    });
  }
}
