import { Location } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import { LucideArrowRight, LucideEye, LucideEyeOff } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { z } from "zod";
import { login } from "@/api/auth";
import { getAuthProviders } from "@/api/discovery";
import { Field } from "@/components/field";
import { Spinner } from "@/components/spinner";
import { toast } from "@/components/toaster";
import { googleAccount } from "@/lib/google-account";
import { seo } from "@/lib/seo";
import { signIn } from "@/lib/sign-in";
import { errorMessage } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import type { FirstStep } from "./login-code";

const Schema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

@Component({
  selector: "app-login",
  imports: [Field, FormField, LucideArrowRight, LucideEye, LucideEyeOff, RouterLink, Spinner],
  template: `
    <div class="animate-fade-in space-y-8">
      <div>
        <h1 class="text-3xl font-semibold">Sign in</h1>
        <p class="mt-2 text-sm text-muted-foreground">
          New here?
          <a routerLink="/register" [state]="{ from: returnTo }" class="font-medium text-foreground underline underline-offset-4">Create an account</a>
        </p>
      </div>

      <form class="space-y-5" (submit)="form.submit($event, onSubmit)">
        <app-field label="Email" [error]="form.error(form.fields.email)">
          <input
            type="email"
            autocomplete="email"
            placeholder="you@example.com"
            class="input"
            [formField]="form.fields.email"
          />
        </app-field>

        <app-field label="Password" [error]="form.error(form.fields.password)">
          <div class="relative">
            <input
              [type]="show() ? 'text' : 'password'"
              autocomplete="current-password"
              placeholder="••••••••••"
              class="input pr-10"
              [formField]="form.fields.password"
            />
            <button
              type="button"
              class="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-muted-foreground transition-colors hover:text-foreground"
              [attr.aria-label]="show() ? 'Hide password' : 'Show password'"
              (click)="show.set(!show())"
            >
              @if (show()) {
                <svg lucideEyeOff class="h-4 w-4"></svg>
              } @else {
                <svg lucideEye class="h-4 w-4"></svg>
              }
            </button>
          </div>
        </app-field>
        <a routerLink="/forgot-password" class="inline-block text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">Forgot password?</a>

        <button type="submit" class="btn btn-primary btn-lg w-full" [disabled]="form.saving()">
          @if (form.saving()) {
            <app-spinner />
          } @else {
            Sign in <svg lucideArrowRight></svg>
          }
        </button>
      </form>

      @if (providers.isLoading() || providers.data()?.providers?.length) {
        <div class="flex items-center gap-3 text-xs text-muted-foreground">
          <span class="h-px flex-1 bg-border"></span>
          Or continue with
          <span class="h-px flex-1 bg-border"></span>
        </div>
      }
      @if (providers.isLoading()) {
        <div class="grid grid-cols-2 gap-3">
          <div class="skeleton h-10 rounded-full"></div>
          <div class="skeleton h-10 rounded-full"></div>
        </div>
      } @else {
        @if (google(); as g) {
          <div class="space-y-3 text-center">
            <a class="btn btn-outline w-full" [href]="g.authorizationUrl">Continue as {{ googleAccount.hint() }}</a>
            <a class="inline-block text-xs text-muted-foreground underline underline-offset-4" [href]="g.authorizationUrl + '?prompt=select_account'"
              >Use another account</a
            >
          </div>
        }
        <div class="grid grid-cols-[repeat(auto-fit,minmax(40%,1fr))] gap-3">
          @for (p of others(); track p.id) {
            <a class="btn btn-outline" [href]="p.authorizationUrl">{{ p.label }}</a>
          }
        </div>
      }
    </div>
  `,
})
export class LoginPage {
  private readonly router = inject(Router);
  protected readonly returnTo =
    (inject(Location).getState() as { from?: string } | null)?.from ?? "/";

  protected readonly show = signal(false);
  protected readonly form = zodForm(Schema, { email: "", password: "" });
  protected readonly providers = injectQuery(() => ({
    queryKey: ["auth", "providers"],
    queryFn: getAuthProviders,
    staleTime: 10 * 60_000,
  }));
  protected readonly googleAccount = googleAccount;
  /** Only when this browser has used a Google account before. */
  protected readonly google = computed(() =>
    googleAccount.hint() ? this.providers.data()?.providers?.find((p) => p.id === "google") : undefined,
  );
  protected readonly others = computed(() => this.providers.data()?.providers?.filter((p) => p !== this.google()));

  constructor() {
    seo({ title: "Sign in" });
  }

  protected readonly onSubmit = async ({ email, password }: z.infer<typeof Schema>) => {
    try {
      const answer = await login(email, password);
      if ("ticket" in answer) {
        const step: FirstStep = { ticket: answer.ticket, from: this.returnTo };
        await this.router.navigateByUrl("/login/code", { state: step });
        return;
      }
      const profile = await signIn(answer.accessToken);
      toast.success(`Welcome back, ${profile.displayName ?? profile.email}`);
      await this.router.navigateByUrl(this.returnTo, { replaceUrl: true });
    } catch (err) {
      toast.error(errorMessage(err, "Sign-in failed"));
    }
  };
}
