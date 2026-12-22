import { Location } from "@angular/common";
import { Component, inject, signal } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import { LucideArrowRight, LucideEye, LucideEyeOff } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { z } from "zod";
import { login, me } from "@/api/auth";
import { getAuthProviders } from "@/api/discovery";
import { Field } from "@/components/field";
import { Spinner } from "@/components/spinner";
import { toast } from "@/components/toaster";
import { seo } from "@/lib/seo";
import { errorMessage } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";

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
        <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Welcome back</p>
        <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight">Sign in</h1>
        <p class="mt-2 text-sm text-muted-foreground">
          New here?
          <a routerLink="/register" class="font-medium underline-offset-4 hover:underline">Create an account</a>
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

        <app-field label="Password" class="relative" [error]="form.error(form.fields.password)">
          <a
            [routerLink]="[]"
            class="absolute right-0 top-0 !mt-0 text-xs text-muted-foreground underline-offset-4 hover:underline"
            >Forgot?</a
          >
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
              class="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-muted-foreground transition-colors hover:text-foreground"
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

        <button type="submit" class="btn btn-accent btn-lg w-full" [disabled]="form.saving()">
          @if (form.saving()) {
            <app-spinner />
          } @else {
            Sign in <svg lucideArrowRight></svg>
          }
        </button>
      </form>

      <div class="flex items-center gap-3 text-xs text-muted-foreground">
        <span class="h-px flex-1 bg-border"></span>
        Or continue with
        <span class="h-px flex-1 bg-border"></span>
      </div>

      @if (providers.isLoading()) {
        <div class="grid grid-cols-2 gap-3">
          <div class="h-10 animate-pulse rounded-md bg-muted"></div>
          <div class="h-10 animate-pulse rounded-md bg-muted"></div>
        </div>
      } @else {
        <div class="grid grid-cols-[repeat(auto-fit,minmax(40%,1fr))] gap-3">
          @for (p of providers.data()?.providers; track p.id) {
            <a class="btn btn-outline" [href]="p.authorizationUrl">{{ p.label }}</a>
          } @empty {
            <p class="rounded-md border bg-muted/40 px-3 py-2 text-center text-xs text-muted-foreground">
              Social login isn't configured on this server. Use email + password above.
            </p>
          }
        </div>
      }
    </div>
  `,
})
export class LoginPage {
  private readonly router = inject(Router);
  private readonly returnTo =
    (inject(Location).getState() as { from?: string } | null)?.from ?? "/";

  protected readonly show = signal(false);
  protected readonly form = zodForm(Schema, { email: "", password: "" });
  protected readonly providers = injectQuery(() => ({
    queryKey: ["auth", "providers"],
    queryFn: getAuthProviders,
    staleTime: 10 * 60_000,
  }));

  constructor() {
    seo({ title: "Sign in" });
  }

  protected readonly onSubmit = async ({ email, password }: z.infer<typeof Schema>) => {
    try {
      auth.setAccessToken((await login(email, password)).accessToken);
      const profile = await me();
      auth.setUser(profile);
      await cart.fetch();
      toast.success(`Welcome back, ${profile.displayName ?? profile.email}`);
      await this.router.navigateByUrl(this.returnTo, { replaceUrl: true });
    } catch (err) {
      toast.error(errorMessage(err, "Sign-in failed"));
    }
  };
}
