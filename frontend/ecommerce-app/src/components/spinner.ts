import { Component, input } from "@angular/core";
import { LucideLoaderCircle } from "@lucide/angular";

@Component({
  selector: "app-spinner",
  imports: [LucideLoaderCircle],
  host: { class: "inline-flex items-center gap-2 text-sm text-muted-foreground" },
  template: `
    <svg lucideLoaderCircle class="h-4 w-4 animate-spin"></svg>
    @if (label()) {
      <span>{{ label() }}</span>
    }
  `,
})
export class Spinner {
  readonly label = input<string>();
}

@Component({
  selector: "app-page-spinner",
  imports: [Spinner],
  host: { class: "flex min-h-[40vh] items-center justify-center" },
  template: `<app-spinner [label]="label()" />`,
})
export class PageSpinner {
  readonly label = input("Loading…");
}
