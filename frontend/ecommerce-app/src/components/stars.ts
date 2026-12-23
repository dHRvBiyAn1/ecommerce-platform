import { Component, input } from "@angular/core";

/** Five stars, filled up to the rating. */
@Component({
  selector: "app-stars",
  host: { class: "relative inline-block whitespace-nowrap leading-none tracking-[0.15em]", "aria-hidden": "true" },
  template: `
    <span class="text-foreground/15">★★★★★</span>
    <span class="absolute inset-y-0 left-0 overflow-hidden text-amber-500" [style.width.%]="rating() * 20">★★★★★</span>
  `,
})
export class Stars {
  readonly rating = input.required<number>();
}
