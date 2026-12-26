import { Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { Field } from "@/components/field";
import { seo } from "@/lib/seo";

/** shortcut: only the page, the form stays closed until the shop can send emails. */
@Component({
  selector: "app-forgot-password",
  imports: [Field, RouterLink],
  template: `
    <div class="animate-fade-in space-y-8">
      <div>
        <h1 class="text-3xl font-semibold">Forgot password?</h1>
        <p class="mt-2 text-sm text-muted-foreground">
          Remember it again?
          <a routerLink="/login" class="font-medium text-foreground underline underline-offset-4">Sign in</a>
        </p>
      </div>

      <p id="reset-closed" class="card p-4 text-sm">
        We cannot send reset emails yet. If your account uses a Google address, you can sign in with Google instead.
      </p>

      <form class="space-y-5" (submit)="$event.preventDefault()">
        <app-field label="Email">
          <input type="email" placeholder="you@example.com" class="input" disabled aria-describedby="reset-closed" />
        </app-field>
        <button type="submit" class="btn btn-primary btn-lg w-full" disabled>Send link</button>
      </form>
    </div>
  `,
})
export class ForgotPasswordPage {
  constructor() {
    seo({ title: "Forgot password" });
  }
}
