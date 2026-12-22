import { Component, inject } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { me } from "@/api/auth";
import { PageSpinner } from "@/components/spinner";
import { toast } from "@/components/toaster";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";

/**
 * The backend sends people here after a social login, as /oauth2/redirect#token=<jwt>.
 * The part after # never reaches a server.
 */
@Component({
  selector: "app-oauth2-redirect",
  imports: [PageSpinner],
  template: `<app-page-spinner label="Signing you in…" />`,
})
export class OAuth2RedirectPage {
  private readonly router = inject(Router);

  constructor() {
    void this.signIn(new URLSearchParams(inject(ActivatedRoute).snapshot.fragment ?? "").get("token"));
  }

  private async signIn(token: string | null) {
    let goTo = "/login";
    if (!token) {
      toast.error("OAuth2 login failed — no token received.");
    } else {
      auth.setAccessToken(token);
      try {
        const [profile] = await Promise.all([me(), cart.fetch()]);
        auth.setUser(profile);
        toast.success(`Welcome, ${profile.displayName ?? profile.email}`);
        goTo = "/";
      } catch {
        toast.error("Could not load your profile. Please try again.");
      }
    }
    await this.router.navigateByUrl(goTo, { replaceUrl: true });
  }
}
