import { Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideArrowLeft, LucideLogOut, LucideShieldAlert } from "@lucide/angular";
import { injectSignOut } from "@/lib/sign-out";
import { auth } from "@/stores/auth";

@Component({
  selector: "app-unauthorized",
  imports: [RouterLink, LucideArrowLeft, LucideLogOut, LucideShieldAlert],
  template: `
    <div class="relative flex min-h-[80vh] items-center justify-center overflow-hidden p-6">
      <div class="absolute inset-0 -z-10 flex items-center justify-center">
        <div class="h-96 w-96 rounded-full bg-destructive/10 blur-3xl"></div>
        <div class="ml-24 h-72 w-72 rounded-full bg-accent/5 blur-3xl"></div>
      </div>

      <div
        class="w-full max-w-md rounded-2xl border border-white/10 bg-background/40 p-8 text-center shadow-2xl backdrop-blur-xl md:p-10"
      >
        <div class="mx-auto mb-6 grid h-16 w-16 place-items-center rounded-full bg-destructive/10 text-destructive">
          <svg lucideShieldAlert class="h-8 w-8"></svg>
        </div>

        <h1 class="font-display text-2xl font-bold tracking-tight text-foreground md:text-3xl">Access Restricted</h1>

        <p class="mt-4 text-sm leading-relaxed text-muted-foreground">
          Sellers and administrators are restricted from using storefront shopping pages. Please use the management
          console to manage your catalog and orders.
        </p>

        <div class="mt-8 flex flex-col gap-3">
          @if (auth.isSeller()) {
            <a routerLink="/admin" class="btn btn-accent w-full">Go to Console</a>
          } @else {
            <a routerLink="/" class="btn btn-outline w-full"><svg lucideArrowLeft></svg> Back to Home</a>
          }
          <button
            type="button"
            class="btn btn-ghost w-full text-muted-foreground hover:text-foreground"
            (click)="signOut('/login')"
          >
            <svg lucideLogOut></svg> Sign in as different user
          </button>
        </div>
      </div>
    </div>
  `,
})
export class UnauthorizedPage {
  protected readonly auth = auth;
  protected readonly signOut = injectSignOut();
}
