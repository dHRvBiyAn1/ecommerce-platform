import { Component, inject } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { toast } from "@/components/toaster";
import { googleAccount } from "@/lib/google-account";
import { signIn } from "@/lib/sign-in";
import type { FirstStep } from "./login-code";

/**
 * The backend sends people here after a social login, as /oauth2/redirect#token=<jwt>,
 * or as #ticket=<ticket> when they have two-step login.
 * The part after # never reaches a server.
 */
@Component({
  selector: "app-oauth2-redirect",
  template: `
    <div class="mx-auto max-w-sm space-y-5 px-6 py-24" role="status">
      <p class="text-sm text-muted-foreground">Signing you in…</p>
      <div class="skeleton h-9 w-2/3"></div>
      <div class="skeleton h-10"></div>
      <div class="skeleton h-10"></div>
    </div>
  `,
})
export class OAuth2RedirectPage {
  private readonly router = inject(Router);

  constructor() {
    void this.signIn(new URLSearchParams(inject(ActivatedRoute).snapshot.fragment ?? ""));
  }

  private async signIn(result: URLSearchParams) {
    const token = result.get("token");
    const ticket = result.get("ticket");
    const google = result.get("provider") === "GOOGLE";
    if (ticket) {
      const step: FirstStep = { ticket, google };
      await this.router.navigateByUrl("/login/code", { replaceUrl: true, state: step });
      return;
    }
    let goTo = "/login";
    if (result.get("error") === "account_disabled") {
      toast.error("This account is disabled. Please contact us.");
    } else if (!token) {
      toast.error("OAuth2 login failed — no token received.");
    } else {
      try {
        const profile = await signIn(token);
        if (google) googleAccount.remember(profile.email);
        toast.success(`Welcome, ${profile.displayName ?? profile.email}`);
        goTo = "/";
      } catch {
        toast.error("Could not load your profile. Please try again.");
      }
    }
    await this.router.navigateByUrl(goTo, { replaceUrl: true });
  }
}
