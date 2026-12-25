import { Location } from "@angular/common";
import { Component, inject } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { Router } from "@angular/router";
import { z } from "zod";
import { updateProfile } from "@/api/auth";
import { refreshAccessToken } from "@/api/client";
import { Field } from "@/components/field";
import { Spinner } from "@/components/spinner";
import { toast } from "@/components/toaster";
import { MobileSchema } from "@/lib/mobile";
import { seo } from "@/lib/seo";
import { injectSignOut } from "@/lib/sign-out";
import { errorMessage } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import { auth } from "@/stores/auth";

const Schema = z.object({ phone: MobileSchema });

/** Customers and sellers without a mobile number come here from every address, and go on with one. */
@Component({
  selector: "app-mobile-number",
  imports: [Field, FormField, Spinner],
  template: `
    <div class="animate-fade-in space-y-8">
      <div>
        <h1 class="text-3xl font-semibold">Your mobile number</h1>
        <p class="mt-2 text-sm text-muted-foreground">
          We need it for your orders and deliveries. You only do this once, and we send no code.
        </p>
      </div>
      <form class="space-y-5" (submit)="form.submit($event, save)">
        <app-field label="Mobile number" [error]="form.error(form.fields.phone)">
          <input class="input" type="tel" autocomplete="tel" placeholder="+91 98765 43210" [formField]="form.fields.phone" />
        </app-field>
        <button type="submit" class="btn btn-primary btn-lg w-full" [disabled]="form.saving()">
          @if (form.saving()) {
            <app-spinner />
          } @else {
            Continue
          }
        </button>
      </form>
      <p class="text-center text-sm text-muted-foreground">
        Signed in as {{ auth.user()?.email }}.
        <button type="button" class="font-medium text-foreground underline underline-offset-4" (click)="signOut('/')">Sign out</button>
      </p>
    </div>
  `,
})
export class MobileNumberPage {
  private readonly router = inject(Router);
  private readonly returnTo = (inject(Location).getState() as { from?: string } | null)?.from ?? "/";
  protected readonly auth = auth;
  protected readonly signOut = injectSignOut();
  protected readonly form = zodForm(Schema, { phone: "" });

  constructor() {
    seo({ title: "Your mobile number", noindex: true });
  }

  protected readonly save = async ({ phone }: z.infer<typeof Schema>) => {
    try {
      auth.setUser(await updateProfile({ phone }));
      // The token of now says that the number is missing. Only a new one opens the shop.
      if (await refreshAccessToken()) {
        await this.router.navigateByUrl(this.returnTo, { replaceUrl: true });
      } else {
        toast.success("Number saved. Please sign in again.");
        await this.signOut("/login");
      }
    } catch (err) {
      toast.error(errorMessage(err, "Could not save your number"));
    }
  };
}
