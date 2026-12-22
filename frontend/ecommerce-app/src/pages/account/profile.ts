import { Tab, TabContent, TabList, TabPanel, Tabs } from "@angular/aria/tabs";
import { Component, computed, effect, inject, input } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import {
  LucideActivity,
  LucideBadgeCheck,
  LucideMail,
  LucideMapPin,
  LucidePhone,
  LucideShield,
  LucideUser,
} from "@lucide/angular";
import { QueryClient, injectQuery } from "@tanstack/angular-query";
import { z } from "zod";
import { changePassword, me, updateProfile } from "@/api/auth";
import type { Address, UserProfile } from "@/api/types";
import { AddressFields, AddressSchema, EMPTY_ADDRESS, PhoneSchema } from "@/components/address-fields";
import { Field } from "@/components/field";
import { Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { initials } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import { auth } from "@/stores/auth";

const CARD =
  "card block rounded-2xl border-white/10 bg-card/45 shadow-xl backdrop-blur-md transition-all duration-300 hover:border-accent/20";

const ProfileSchema = z.object({
  displayName: z.string().min(2).max(80),
  phone: PhoneSchema.or(z.literal("")),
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

/** The address without missing values, as the form needs it. */
const filled = (address?: Address | null) => {
  const values = { ...EMPTY_ADDRESS };
  for (const key of Object.keys(values) as (keyof Address)[]) values[key] = address?.[key] ?? values[key];
  return values;
};

@Component({
  selector: "app-identity-card",
  imports: [Field, FormField, Spinner],
  host: { class: CARD },
  template: `
    <div class="card-header"><h2 class="card-title">Identity</h2></div>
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

      <div class="separator"></div>
      <div class="text-xs text-muted-foreground">Roles: {{ user().roles.join(", ") || "—" }}</div>

      <button type="submit" class="btn btn-accent" [disabled]="save.isPending()">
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
    this.save.mutate({ displayName, phone: phone || null, imageUrl: imageUrl || null });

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
  host: { class: CARD },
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
    done: () => "Password changed. You may be asked to sign in again next time.",
    failed: "Could not change password",
    then: () => this.form.reset(NO_PASSWORDS),
  });
}

@Component({
  selector: "app-address-card",
  imports: [AddressFields, Spinner],
  host: { class: CARD },
  template: `
    <div class="card-header">
      <h2 class="card-title">{{ heading() }}</h2>
      <p class="card-description">{{ description() }}</p>
    </div>
    <form class="card-content grid gap-3 sm:grid-cols-2" (submit)="form.submit($event, send)">
      <app-address-fields [fields]="form.fields" [error]="form.error" />
      <div class="flex items-center justify-between gap-2 pt-2 sm:col-span-2">
        <button type="submit" class="btn btn-accent" [disabled]="save.isPending()">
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
  imports: [
    AddressCard,
    IdentityCard,
    LucideActivity,
    LucideBadgeCheck,
    LucideMail,
    LucideMapPin,
    LucidePhone,
    LucideShield,
    LucideUser,
    PasswordCard,
    Spinner,
    Tab,
    TabContent,
    TabList,
    TabPanel,
    Tabs,
  ],
  template: `
    <div class="container relative py-12">
      <div class="absolute inset-0 -z-10 flex justify-center overflow-hidden">
        <div class="h-96 w-[600px] rounded-full bg-accent/5 blur-3xl"></div>
        <div class="ml-96 h-80 w-80 rounded-full bg-destructive/5 blur-3xl"></div>
      </div>

      <header class="mb-10">
        <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Account settings</p>
        <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight">Profile</h1>
      </header>

      @if (profile.isLoading()) {
        <app-spinner />
      } @else if (profile.data(); as user) {
        <div class="space-y-8">
          <div class="grid gap-6 md:grid-cols-3">
            <div
              class="relative flex flex-col justify-between gap-6 overflow-hidden rounded-2xl border border-white/10 bg-card/45 p-6 shadow-xl backdrop-blur-md sm:flex-row sm:items-center md:col-span-2"
            >
              <div class="absolute -right-20 -top-20 h-48 w-48 rounded-full bg-accent/10 blur-2xl"></div>
              <div class="flex min-w-0 items-center gap-6">
                @if (user.imageUrl) {
                  <img
                    [src]="user.imageUrl"
                    [alt]="user.displayName ?? 'Profile'"
                    class="h-20 w-20 rounded-full object-cover ring-2 ring-accent/30"
                  />
                } @else {
                  <div
                    class="grid h-20 w-20 place-items-center rounded-full bg-accent/15 font-display text-2xl font-bold text-accent"
                  >
                    {{ initials(user.displayName ?? user.email) }}
                  </div>
                }
                <div class="min-w-0">
                  <div class="inline-flex items-center gap-2">
                    <h2 class="truncate font-display text-2xl font-bold tracking-tight">
                      {{ user.displayName ?? "Dear Member" }}
                    </h2>
                    @if (user.roles.includes("ADMIN")) {
                      <span
                        class="inline-flex items-center gap-1 rounded bg-accent/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent"
                      >
                        <svg lucideBadgeCheck class="h-3.5 w-3.5"></svg> Staff
                      </span>
                    }
                  </div>
                  <p class="mt-1 flex items-center gap-2 truncate text-sm text-muted-foreground">
                    <svg lucideMail class="h-3.5 w-3.5"></svg> {{ user.email }}
                  </p>
                  @if (user.phone) {
                    <p class="mt-0.5 flex items-center gap-2 truncate text-sm text-muted-foreground">
                      <svg lucidePhone class="h-3.5 w-3.5"></svg> {{ user.phone }}
                    </p>
                  }
                </div>
              </div>
            </div>

            <div
              class="flex flex-col justify-between rounded-2xl border border-white/10 bg-card/40 p-6 shadow-xl backdrop-blur-md"
            >
              <div>
                <p class="font-mono text-xs uppercase tracking-widest text-muted-foreground">Platform Access</p>
                <div class="mt-3 space-y-2 text-sm">
                  <div class="flex justify-between">
                    <span class="text-muted-foreground">Authorized roles</span>
                    <span class="font-medium">{{ user.roles.join(", ") || "Member" }}</span>
                  </div>
                  <div class="flex justify-between">
                    <span class="text-muted-foreground">Auth method</span>
                    <span class="font-medium">{{ hasPassword() ? "Local Password" : "Google SSO" }}</span>
                  </div>
                </div>
              </div>
              <div class="mt-4 flex items-center gap-2 border-t border-white/5 pt-4 text-xs text-muted-foreground">
                <svg lucideActivity class="h-3.5 w-3.5 animate-pulse text-accent"></svg>
                <span>Account status: Healthy</span>
              </div>
            </div>
          </div>

          <div ngTabs>
            <div
              ngTabList
              selectedTab="identity"
              class="tabs-list mb-8 flex h-auto w-full justify-start gap-8 rounded-none border-b border-white/10 bg-transparent p-0"
            >
              <button type="button" ngTab value="identity" [class]="tabClass">
                <svg lucideUser class="mr-2 h-4 w-4"></svg> Personal info
              </button>
              @if (hasPassword()) {
                <button type="button" ngTab value="security" [class]="tabClass">
                  <svg lucideShield class="mr-2 h-4 w-4"></svg> Security
                </button>
              }
              <button type="button" ngTab value="addresses" [class]="tabClass">
                <svg lucideMapPin class="mr-2 h-4 w-4"></svg> Address book
              </button>
            </div>

            <div ngTabPanel value="identity" class="tab-panel mt-0">
              <ng-template ngTabContent><app-identity-card class="max-w-2xl" [user]="user" /></ng-template>
            </div>
            @if (hasPassword()) {
              <div ngTabPanel value="security" class="tab-panel mt-0">
                <ng-template ngTabContent><app-password-card class="max-w-2xl" /></ng-template>
              </div>
            }
            <div ngTabPanel value="addresses" class="tab-panel mt-0">
              <ng-template ngTabContent>
                <div class="grid gap-6 md:grid-cols-2">
                  <app-address-card
                    heading="Shipping address"
                    description="We'll ship every order here unless you choose another at checkout."
                    kind="shippingAddress"
                    [address]="user.shippingAddress"
                  />
                  <app-address-card
                    heading="Billing address"
                    description="Used on invoices and receipts."
                    kind="billingAddress"
                    [address]="user.billingAddress"
                    [copyFrom]="user.shippingAddress"
                  />
                </div>
              </ng-template>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class ProfilePage {
  protected readonly initials = initials;
  protected readonly tabClass =
    "tab rounded-none border-b-2 border-transparent px-1 py-3 tracking-wide aria-selected:border-accent aria-selected:bg-transparent aria-selected:shadow-none";

  protected readonly profile = injectQuery(() => ({ queryKey: ["me"], queryFn: me }));
  protected readonly hasPassword = computed(() => this.profile.data()?.hasPassword !== false);
}
