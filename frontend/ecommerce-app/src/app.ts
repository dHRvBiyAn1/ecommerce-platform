import { Component, effect, inject, untracked } from "@angular/core";
import { Router, RouterOutlet } from "@angular/router";
import { LucideRefreshCcw, LucideTriangleExclamationPoint } from "@lucide/angular";
import { Toaster } from "@/components/toaster";
import { applyTheme } from "@/lib/theme";
import { auth } from "@/stores/auth";

@Component({
  selector: "app-root",
  imports: [LucideRefreshCcw, LucideTriangleExclamationPoint, RouterOutlet, Toaster],
  template: `
    @boundary {
      <router-outlet />
    } @error (let retry = $reset) {
      <div class="grid min-h-screen place-items-center bg-background p-6 text-center">
        <div class="max-w-md">
          <div class="mx-auto grid h-14 w-14 place-items-center rounded-full bg-destructive/10 text-destructive">
            <svg lucideTriangleExclamationPoint class="h-6 w-6"></svg>
          </div>
          <h1 class="mt-6 font-display text-3xl font-semibold tracking-tight">Something snapped.</h1>
          <p class="mt-2 text-sm text-muted-foreground">
            The page hit an unexpected error. We've logged it. Try reloading — most of the time that's all it takes.
          </p>
          <div class="mt-6 flex justify-center gap-3">
            <button type="button" class="btn btn-accent" (click)="reload()"><svg lucideRefreshCcw></svg> Reload</button>
            <button type="button" class="btn btn-outline" (click)="retry()">Try again</button>
          </div>
        </div>
      </div>
    }
    <app-toaster />
  `,
})
export class App {
  constructor() {
    effect(applyTheme);

    // When the sign-in is lost on a page that needs it, run the route guards again.
    const router = inject(Router);
    let hadToken = false;
    effect(() => {
      const hasToken = Boolean(auth.accessToken());
      if (hadToken && !hasToken && !untracked(router.currentNavigation)) {
        void router.navigateByUrl(router.url, { onSameUrlNavigation: "reload", replaceUrl: true });
      }
      hadToken = hasToken;
    });

    // Also when a renewed token says that the mobile number is missing. The sign-in pages move on by themselves.
    effect(() => {
      const settled = !router.currentNavigation() && router.navigated;
      if (auth.lacksPhone() && settled && !/^\/(login|register|oauth2|mobile-number)\b/.test(router.url)) {
        void router.navigateByUrl(router.url, { onSameUrlNavigation: "reload", replaceUrl: true });
      }
    });
  }

  protected reload() {
    window.location.reload();
  }
}
