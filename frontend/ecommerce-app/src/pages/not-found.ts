import { Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideFrown } from "@lucide/angular";

@Component({
  selector: "app-not-found",
  imports: [LucideFrown, RouterLink],
  template: `
    <div class="grid min-h-screen place-items-center bg-background p-6 text-center">
      <div>
        <svg lucideFrown class="mx-auto h-12 w-12 text-muted-foreground/50"></svg>
        <p class="mt-6 font-display text-7xl font-semibold tracking-tight">404</p>
        <p class="mt-2 text-sm text-muted-foreground">That page didn't make it past the loading dock.</p>
        <a routerLink="/" class="btn btn-primary mt-6">Take me home</a>
      </div>
    </div>
  `,
})
export class NotFoundPage {}
