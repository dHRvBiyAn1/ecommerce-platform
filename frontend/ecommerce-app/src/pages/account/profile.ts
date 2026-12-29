import { Tab, TabContent, TabList, TabPanel, Tabs } from "@angular/aria/tabs";
import { Component, computed, effect, inject, input } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { QueryClient, injectQuery } from "@tanstack/angular-query";
import { z } from "zod";
import { changePassword, getTwoStep, me, updateProfile } from "@/api/auth";
import type { Address, UserProfile } from "@/api/types";
import { AddressFields, AddressSchema, EMPTY_ADDRESS, filled } from "@/components/address-fields";
import { Field } from "@/components/field";
import { LoginList } from "@/components/login-list";
import { Spinner } from "@/components/spinner";
import { TwoStepCard } from "@/components/two-step-card";
import { injectChange } from "@/lib/change";
import { isMobile } from "@/lib/mobile";
import { seo } from "@/lib/seo";
import { initials } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import { auth } from "@/stores/auth";

const ProfileSchema = z.object({
  displayName: z.string().min(2).max(80),
  phone: z
    .string()
    .trim()
    .refine((text) => isMobile(text) || (text === "" && !auth.needsPhone()), "Enter a valid mobile number"),
  imageUrl: z.string().trim().url("Enter a valid image URL").or(z.literal("")),
});

const PasswordSchema = z
  .object({
    oldPassword: z.string().min(1, "Required"),
    newPassword: z
      .string()
      .min(10, "Min 10 characters")
      .regex(/[a-z]/, "Add a lowercase letter")
      .regex(/[A-Z]/, "Add an uppercase letter")
      .regex(/\d/, "Add a digit"),
    confirm: z.string().min(1, "Required"),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords don't match" });
const NO_PASSWORDS = { oldPassword: "", newPassword: "", confirm: "" };

function injectProfileChange(done: () => string, failed: string) {
  const client = inject(QueryClient);
  return injectChange({
    send: updateProfile,
    done,
    failed,
    then: (user) => {
      client.setQueryData(["me"], user);
      auth.setUser(user);
    },
  });
}

@Component({
  selector: "app-identity-card",
  imports: [Field, FormField, Spinner],
  host: { class: "card block" },
  template: `
    <div class="card-header"><h2 class="card-title">About you</h2></div>
    <form class="card-content space-y-4" (submit)="form.submit($event, send)">
      <div class="flex items-center gap-4">
        @if (user().imageUrl) {
          <img [src]="user().imageUrl" alt="" class="h-16 w-16 rounded-full object-cover" />
        } @else {
          <div class="grid h-16 w-16 place-items-center rounded-full bg-secondary text-lg font-semibold">
            {{ initials(user().displayName ?? user().email) }}
          </div>
        }
        <app-field label="Profile image URL" class="flex-1" [error]="form.error(form.fields.imageUrl)">
          <input class="input" placeholder="https://…" [formField]="form.fields.imageUrl" />
        </app-field>
      </div>

      <app-field label="Email"><input class="input" [value]="user().email" disabled /></app-field>

      <div class="grid gap-4 sm:grid-cols-2">
        <app-field label="Display name" [error]="form.error(form.fields.displayName)">
          <input class="input" [formField]="form.fields.displayName" />
        </app-field>
        <app-field label="Mobile number" [error]="form.error(form.fields.phone)">
          <input class="input" inputmode="tel" placeholder="+91 98765 43210" [formField]="form.fields.phone" />
        </app-field>
      </div>

      <button type="submit" class="btn btn-primary" [disabled]="save.isPending()">
        @if (save.isPending()) {
          <app-spinner />
        } @else {
          Save
        }
      </button>
    </form>
  `,
})
export class IdentityCard {
  readonly user = input.required<UserProfile>();
  protected readonly initials = initials;
  protected readonly form = zodForm(ProfileSchema, { displayName: "", phone: "", imageUrl: "" });
  protected readonly save = injectProfileChange(() => "Profile updated", "Update failed");
  protected readonly send = ({ displayName, phone, imageUrl }: z.infer<typeof ProfileSchema>) =>
    this.save.mutate({ displayName, phone, imageUrl });

  constructor() {
    effect(() => {
      const { displayName, phone, imageUrl } = this.user();
      this.form.reset({ displayName: displayName ?? "", phone: phone ?? "", imageUrl: imageUrl ?? "" });
    });
  }
}

@Component({
  selector: "app-password-card",
  imports: [Field, FormField, Spinner],
  host: { class: "card block" },
  template: `
    <div class="card-header"><h2 class="card-title">Change password</h2></div>
    <form class="card-content space-y-4" (submit)="form.submit($event, save.mutate)">
      <app-field label="Current password" [error]="form.error(form.fields.oldPassword)">
        <input class="input" type="password" autocomplete="current-password" [formField]="form.fields.oldPassword" />
      </app-field>
      <app-field label="New password" [error]="form.error(form.fields.newPassword)">
        <input class="input" type="password" autocomplete="new-password" [formField]="form.fields.newPassword" />
      </app-field>
      <app-field label="Confirm new password" [error]="form.error(form.fields.confirm)">
        <input class="input" type="password" autocomplete="new-password" [formField]="form.fields.confirm" />
      </app-field>
      <button type="submit" class="btn btn-primary" [disabled]="save.isPending()">
        @if (save.isPending()) {
          <app-spinner />
        } @else {
          Update password
        }
      </button>
    </form>
  `,
})
export class PasswordCard {
  protected readonly form = zodForm(PasswordSchema, NO_PASSWORDS);
  protected readonly save = injectChange({
    send: ({ oldPassword, newPassword }: z.infer<typeof PasswordSchema>) => changePassword(oldPassword, newPassword),
    done: () => "Password changed. Your other devices are signed out.",
    failed: "Could not change password",
    reload: [["sessions"]],
    then: () => this.form.reset(NO_PASSWORDS),
  });
}

@Component({
  selector: "app-address-card",
  imports: [AddressFields, Spinner],
  host: { class: "card block" },
  template: `
    <div class="card-header">
      <h2 class="card-title">{{ heading() }}</h2>
      <p class="card-description">{{ description() }}</p>
    </div>
    <form class="card-content grid gap-3 sm:grid-cols-2" (submit)="form.submit($event, send)">
      <app-address-fields [fields]="form.fields" [error]="form.error" />
      <div class="flex items-center justify-between gap-2 pt-2 sm:col-span-2">
        <button type="submit" class="btn btn-primary" [disabled]="save.isPending()">
          @if (save.isPending()) {
            <app-spinner />
          } @else {
            Save
          }
        </button>
        @if (copyFrom()?.fullName || copyFrom()?.street) {
          <button type="button" class="btn btn-ghost btn-sm" (click)="form.reset(filled(copyFrom()))">
            Same as shipping
          </button>
        }
      </div>
    </form>
  `,
})
export class AddressCard {
  readonly heading = input.required<string>();
  readonly description = input.required<string>();
  readonly kind = input.required<"shippingAddress" | "billingAddress">();
  readonly address = input<Address | null>();
  readonly copyFrom = input<Address | null>();

  protected readonly filled = filled;
  protected readonly form = zodForm(AddressSchema, EMPTY_ADDRESS);
  protected readonly save = injectProfileChange(() => `${this.heading()} saved`, "Save failed");
  protected readonly send = (address: Address) => this.save.mutate({ [this.kind()]: address });

  constructor() {
    effect(() => this.form.reset(filled(this.address())));
  }
}

@Component({
  selector: "app-profile",
  imports: [AddressCard, IdentityCard, LoginList, PasswordCard, Tab, TabContent, TabList, TabPanel, Tabs, TwoStepCard],
  template: `
    <h1 class="text-3xl font-semibold">Profile</h1>
    @if (profile.isLoading()) {
      <div class="mt-6 max-w-2xl space-y-5" role="status" aria-label="Loading">
        <div class="skeleton h-10 w-72 rounded-full"></div>
        <div class="skeleton h-80 rounded-2xl"></div>
      </div>
    } @else if (profile.data(); as user) {
      <p class="mt-1 text-sm text-muted-foreground">
        You sign in with {{ hasPassword() ? "your email and password" : "Google" }}.
      </p>
      <div ngTabs class="mt-6">
        <div ngTabList selectedTab="identity" class="tabs-list max-w-full overflow-x-auto !justify-start">
          <button type="button" ngTab value="identity" class="tab">About you</button>
          <button type="button" ngTab value="addresses" class="tab">Addresses</button>
          @if (hasPassword() || twoStepShown()) {
            <button type="button" ngTab value="security" class="tab">Security</button>
          }
          <button type="button" ngTab value="devices" class="tab">My devices</button>
        </div>
        <div ngTabPanel value="identity" class="tab-panel">
          <ng-template ngTabContent><app-identity-card class="max-w-2xl" [user]="user" /></ng-template>
        </div>
        <div ngTabPanel value="addresses" class="tab-panel">
          <ng-template ngTabContent>
            <div class="grid gap-5 xl:grid-cols-2">
              <app-address-card
                heading="Shipping address"
                description="Filled in for you at checkout."
                kind="shippingAddress"
                [address]="user.shippingAddress"
              />
              <app-address-card
                heading="Billing address"
                description="Goes on your orders when it is not the shipping address."
                kind="billingAddress"
                [address]="user.billingAddress"
                [copyFrom]="user.shippingAddress"
              />
            </div>
          </ng-template>
        </div>
        @if (hasPassword() || twoStepShown()) {
          <div ngTabPanel value="security" class="tab-panel" [preserveContent]="true">
            <ng-template ngTabContent>
              <div class="grid items-start gap-5 xl:grid-cols-2">
                @if (hasPassword()) {
                  <app-password-card />
                }
                @if (twoStep.data(); as state) {
                  @if (twoStepShown()) {
                    <app-two-step-card [status]="state" [hasPassword]="hasPassword()" />
                  }
                }
              </div>
            </ng-template>
          </div>
        }
        <div ngTabPanel value="devices" class="tab-panel">
          <ng-template ngTabContent>
            <section class="card max-w-2xl" aria-label="My devices">
              <div class="card-header">
                <h2 class="card-title">My devices</h2>
                <p class="card-description">Where you are signed in. A device you sign out can still work for a few minutes.</p>
              </div>
              <app-login-list class="card-content" />
            </section>
          </ng-template>
        </div>
      </div>
    } @else {
      <p class="card mt-6 p-10 text-center text-muted-foreground" role="alert">We could not load your profile.</p>
    }
  `,
})
export class ProfilePage {
  protected readonly profile = injectQuery(() => ({ queryKey: ["me"], queryFn: me }));
  protected readonly twoStep = injectQuery(() => ({ queryKey: ["two-step"], queryFn: getTwoStep }));
  /** Somebody who has it on must be able to switch it off, also when the server lost its key. */
  protected readonly twoStepShown = computed(() => this.twoStep.data()?.available || this.twoStep.data()?.enabled);
  protected readonly hasPassword = computed(() => this.profile.data()?.hasPassword !== false);

  constructor() {
    seo({ title: "Profile", noindex: true });
  }
}
