import { Location } from "@angular/common";
import { Component, inject } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import type { z } from "zod";
import { loginWithCode } from "@/api/auth";
import { ApiError } from "@/api/client";
import { Field } from "@/components/field";
import { Spinner } from "@/components/spinner";
import { toast } from "@/components/toaster";
import { googleAccount } from "@/lib/google-account";
import { seo } from "@/lib/seo";
import { CodeSchema, signIn } from "@/lib/sign-in";
import { errorMessage } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";

/** What the first step of the login hands over. It is not in the address, so nobody can copy it. */
export interface FirstStep {
  ticket: string;
  from?: string;
  google?: boolean;
}

/** The second step of the login, for people who switched it on. */
@Component({
  selector: "app-login-code",
  imports: [Field, FormField, RouterLink, Spinner],
  template: `
    <div class="animate-fade-in space-y-8">
      <div>
        <h1 class="text-3xl font-semibold">Enter your code</h1>
        <p class="mt-2 text-sm text-muted-foreground">
          Open the authenticator app on your phone and type the 6 digits. No phone? Use one of your backup codes.
        </p>
      </div>
      <form class="space-y-5" (submit)="form.submit($event, onSubmit)">
        <app-field label="Code" [error]="form.error(form.fields.code)">
          <input class="input" autocomplete="one-time-code" autocapitalize="characters" [formField]="form.fields.code" />
        </app-field>
        <button type="submit" class="btn btn-primary btn-lg w-full" [disabled]="form.saving()">
          @if (form.saving()) {
            <app-spinner />
          } @else {
            Sign in
          }
        </button>
      </form>
      <a routerLink="/login" class="inline-block text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
        >Use another account</a
      >
    </div>
  `,
})
export class LoginCodePage {
  private readonly router = inject(Router);
  private readonly step = inject(Location).getState() as Partial<FirstStep> | null;
  protected readonly form = zodForm(CodeSchema, { code: "" });

  constructor() {
    seo({ title: "Enter your code", noindex: true });
    if (!this.step?.ticket) this.startAgain();
  }

  private startAgain() {
    void this.router.navigateByUrl("/login", { replaceUrl: true, state: { from: this.step?.from } });
  }

  protected readonly onSubmit = async ({ code }: z.infer<typeof CodeSchema>) => {
    try {
      const profile = await signIn(await loginWithCode(this.step?.ticket ?? "", code));
      if (this.step?.google) googleAccount.remember(profile.email);
      toast.success(`Welcome back, ${profile.displayName ?? profile.email}`);
      await this.router.navigateByUrl(this.step?.from ?? "/", { replaceUrl: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        toast.error("That took too long. Please sign in again.");
        this.startAgain();
      } else {
        toast.error(errorMessage(err, "Sign-in failed"));
      }
    }
  };
}
