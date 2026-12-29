import { Location } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import { LucideArrowRight, LucideCircleCheck, LucideEye, LucideEyeOff } from "@lucide/angular";
import { z } from "zod";
import { login, register } from "@/api/auth";
import { Field } from "@/components/field";
import { Spinner } from "@/components/spinner";
import { toast } from "@/components/toaster";
import { MobileSchema } from "@/lib/mobile";
import { seo } from "@/lib/seo";
import { signIn } from "@/lib/sign-in";
import { errorMessage } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";

const Schema = z.object({
  displayName: z.string().min(2, "Min 2 characters").max(80),
  email: z.string().email("Enter a valid email"),
  phone: MobileSchema,
  password: z
    .string()
    .min(10, "Min 10 characters")
    .regex(/[a-z]/, "Add a lowercase letter")
    .regex(/[A-Z]/, "Add an uppercase letter")
    .regex(/\d/, "Add a digit"),
});

@Component({
  selector: "app-register",
  imports: [Field, FormField, LucideArrowRight, LucideCircleCheck, LucideEye, LucideEyeOff, RouterLink, Spinner],
  template: `
    <div class="animate-fade-in space-y-8">
      <div>
        <h1 class="text-3xl font-semibold">Create your account</h1>
        <p class="mt-2 text-sm text-muted-foreground">
          Already have one?
          <a routerLink="/login" [state]="{ from: returnTo }" class="font-medium text-foreground underline underline-offset-4">Sign in</a>
        </p>
      </div>

      <form class="space-y-5" (submit)="form.submit($event, onSubmit)">
        <app-field label="Display name" [error]="form.error(form.fields.displayName)">
          <input
            autocomplete="name"
            placeholder="What should we call you?"
            class="input"
            [formField]="form.fields.displayName"
          />
        </app-field>

        <app-field label="Email" [error]="form.error(form.fields.email)">
          <input
            type="email"
            autocomplete="email"
            placeholder="you@example.com"
            class="input"
            [formField]="form.fields.email"
          />
        </app-field>

        <app-field label="Mobile number" [error]="form.error(form.fields.phone)">
          <input class="input" type="tel" autocomplete="tel" placeholder="+91 98765 43210" [formField]="form.fields.phone" />
        </app-field>

        <app-field label="Password">
          <div class="relative">
            <input
              [type]="show() ? 'text' : 'password'"
              autocomplete="new-password"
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
          <ul class="grid grid-cols-2 gap-1 pt-1 text-xs text-muted-foreground">
            @for (c of checks(); track c.label) {
              <li class="inline-flex items-center gap-1.5" [class.text-emerald-600]="c.ok">
                <svg lucideCircleCheck class="h-3.5 w-3.5" [class]="c.ok ? 'opacity-100' : 'opacity-30'"></svg>
                {{ c.label }}
              </li>
            }
          </ul>
        </app-field>

        <button type="submit" class="btn btn-primary btn-lg w-full" [disabled]="form.saving()">
          @if (form.saving()) {
            <app-spinner />
          } @else {
            Create account <svg lucideArrowRight></svg>
          }
        </button>

        <p class="text-center text-xs text-muted-foreground">
          Read which data we keep in our <a routerLink="/privacy" class="underline underline-offset-4">privacy notes</a>.
        </p>
      </form>
    </div>
  `,
})
export class RegisterPage {
  private readonly router = inject(Router);
  protected readonly returnTo =
    (inject(Location).getState() as { from?: string } | null)?.from ?? "/";

  protected readonly show = signal(false);
  protected readonly form = zodForm(
    Schema,
    { displayName: "", email: "", phone: "", password: "" },
    { showErrorsOnBlur: true },
  );
  protected readonly checks = computed(() => {
    const { password } = this.form.model();
    return [
      { ok: password.length >= 10, label: "10+ characters" },
      { ok: /[a-z]/.test(password), label: "lowercase" },
      { ok: /[A-Z]/.test(password), label: "uppercase" },
      { ok: /\d/.test(password), label: "digit" },
    ];
  });

  constructor() {
    seo({ title: "Create your account" });
  }

  protected readonly onSubmit = async (values: z.infer<typeof Schema>) => {
    try {
      await register(values);
      const answer = await login(values.email, values.password);
      // A new account has no two-step login yet.
      if ("accessToken" in answer) await signIn(answer.accessToken);
      toast.success("Welcome to Étoile");
      await this.router.navigateByUrl(this.returnTo, { replaceUrl: true });
    } catch (err) {
      toast.error(errorMessage(err, "Registration failed"));
    }
  };
}
