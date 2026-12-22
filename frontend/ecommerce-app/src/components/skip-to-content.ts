import { Component } from "@angular/core";

/** Hidden until focused. Lets keyboard users jump over the navigation. */
@Component({
  selector: "app-skip-to-content",
  template: `
    <a
      href="#main-content"
      class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-lg focus:ring-2 focus:ring-ring"
      (click)="skip($event)"
    >
      Skip to main content
    </a>
  `,
})
export class SkipToContent {
  protected skip(event: Event) {
    // With <base href="/">, following the link would leave the page.
    event.preventDefault();
    document.getElementById("main-content")?.focus();
  }
}
