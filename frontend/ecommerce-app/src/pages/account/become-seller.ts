import { Location } from "@angular/common";
import { Component, inject } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { RouterLink } from "@angular/router";
import { injectQuery } from "@tanstack/angular-query";
import { z } from "zod";
import { applyAsSeller, getMyApplication } from "@/api/seller";
import { AddressFields, AddressSchema, EMPTY_ADDRESS, PhoneSchema } from "@/components/address-fields";
import { Field } from "@/components/field";
import { PageSpinner, Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { statusBadge } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";

const Schema = z.object({
  businessName: z.string().trim().min(2).max(180),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9A-Z]{15}$|^$/, "GSTIN must be 15 alphanumeric characters"),
  contactPhone: PhoneSchema,
  pickup: AddressSchema,
  bankAccountLast4: z
    .string()
    .trim()
    .regex(/^[0-9]{4}$|^$/, "Last-4 must be 4 digits"),
  notes: z.string().trim().max(4000),
});

/** Shows the user's seller application, and the form when there is none or it was rejected. */
@Component({
  selector: "app-become-seller",
  imports: [AddressFields, Field, FormField, PageSpinner, RouterLink, Spinner],
  template: `
    @if (application.isLoading()) {
      <app-page-spinner />
    } @else {
      @let data = application.data();
      <div class="container max-w-3xl py-12">
        <header class="mb-8">
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Account</p>
          <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight">Become a seller</h1>
          <p class="mt-2 text-sm text-muted-foreground">
            List your products on the platform. Applications are reviewed by an admin and typically take 1-2 business
            days.
          </p>
        </header>

        @if (data) {
          <div class="card mb-6">
            <div class="card-header flex-row items-center justify-between gap-2">
              <h2 class="card-title">Your application</h2>
              <div class="badge" [class]="statusBadge(data.status)">{{ data.status }}</div>
            </div>
            <div class="card-content space-y-3 text-sm">
              <div>
                <span class="text-muted-foreground">Business name:</span>&ngsp;
                <span class="font-medium">{{ data.businessName }}</span>
              </div>
              <div>
                <span class="text-muted-foreground">Submitted:</span>&ngsp;
                <span>{{ localTime(data.submittedAt) }}</span>
              </div>
              @if (data.status === "REJECTED" && data.rejectionReason) {
                <div class="rounded border border-destructive/30 bg-destructive/5 p-3">
                  <div class="text-xs font-semibold uppercase tracking-wide text-destructive">Reason for rejection</div>
                  <div class="mt-1">{{ data.rejectionReason }}</div>
                  <div class="mt-2 text-xs text-muted-foreground">
                    You can submit a new application below addressing this feedback.
                  </div>
                </div>
              }
              @if (data.status === "APPROVED") {
                <div class="rounded border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">
                  Welcome! You can now
                  <a routerLink="/admin/products/new" class="underline">list your first product</a>.
                </div>
              }
              @if (data.status === "PENDING") {
                <div class="text-sm text-muted-foreground">You'll get an email once your application is reviewed.</div>
              }
            </div>
          </div>
        }

        @if (!data || data.status === "REJECTED") {
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">{{ data ? "Re-apply" : "Apply" }}</h2>
            </div>
            <form class="card-content grid gap-4 sm:grid-cols-2" (submit)="form.submit($event, apply.mutate)">
              <app-field label="Business name" class="sm:col-span-2" [error]="form.error(form.fields.businessName)">
                <input class="input" placeholder="Heirloom Goods Pvt Ltd" [formField]="form.fields.businessName" />
              </app-field>
              <app-field label="GSTIN (optional)" [error]="form.error(form.fields.gstin)">
                <input class="input" placeholder="22AAAAA0000A1Z5" [formField]="form.fields.gstin" />
              </app-field>
              <app-field label="Contact phone" [error]="form.error(form.fields.contactPhone)">
                <input
                  class="input"
                  inputmode="tel"
                  placeholder="+91 98765 43210"
                  [formField]="form.fields.contactPhone"
                />
              </app-field>

              <p class="mt-2 text-xs uppercase tracking-[0.18em] text-muted-foreground sm:col-span-2">Pickup address</p>
              <app-address-fields [fields]="form.fields.pickup" [error]="form.error" />

              <app-field label="Bank account last 4 (optional)" [error]="form.error(form.fields.bankAccountLast4)">
                <input
                  class="input"
                  inputmode="numeric"
                  placeholder="1234"
                  [formField]="form.fields.bankAccountLast4"
                />
              </app-field>
              <app-field
                label="Anything you'd like the reviewer to know?"
                class="sm:col-span-2"
                [error]="form.error(form.fields.notes)"
              >
                <textarea class="textarea" rows="4" [formField]="form.fields.notes"></textarea>
              </app-field>

              <div class="flex items-center justify-between gap-2 pt-2 sm:col-span-2">
                <button type="button" class="btn btn-ghost" (click)="location.back()">Cancel</button>
                <button type="submit" class="btn btn-accent" [disabled]="apply.isPending()">
                  @if (apply.isPending()) {
                    <app-spinner />
                  } @else {
                    Submit application
                  }
                </button>
              </div>
            </form>
          </div>
        }
      </div>
    }
  `,
})
export class BecomeSellerPage {
  protected readonly location = inject(Location);
  protected readonly statusBadge = statusBadge;
  protected readonly localTime = (iso: string) => new Date(iso).toLocaleString();

  protected readonly application = injectQuery(() => ({
    queryKey: ["seller-application", "me"],
    queryFn: getMyApplication,
  }));

  protected readonly form = zodForm(Schema, {
    businessName: "",
    gstin: "",
    contactPhone: "",
    pickup: EMPTY_ADDRESS,
    bankAccountLast4: "",
    notes: "",
  });

  protected readonly apply = injectChange({
    send: ({ pickup, gstin, bankAccountLast4, notes, ...rest }: z.infer<typeof Schema>) =>
      applyAsSeller({
        ...rest,
        gstin: gstin || undefined,
        pickupAddress: pickup,
        bankAccountLast4: bankAccountLast4 || undefined,
        notes: notes || undefined,
      }),
    done: () => "Application submitted! An admin will review it shortly.",
    failed: "Submission failed",
    reload: [["seller-application", "me"]],
  });
}
