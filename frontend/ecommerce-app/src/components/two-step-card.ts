import { Component, computed, input, signal } from "@angular/core";
import { FormField } from "@angular/forms/signals";
import { z } from "zod";
import { disableTwoStep, enableTwoStep, setUpTwoStep } from "@/api/auth";
import type { TwoStepSetup, TwoStepStatus } from "@/api/types";
import { Field } from "@/components/field";
import { toast } from "@/components/toaster";
import { injectChange } from "@/lib/change";
import { CodeSchema } from "@/lib/sign-in";
import { zodForm } from "@/lib/zod-form";

/** Switches the login code on and off. */
@Component({
  selector: "app-two-step-card",
  imports: [Field, FormField],
  host: { class: "card block", role: "region", "aria-label": "Two-step login" },
  template: `
    <div class="card-header">
      <h2 class="card-title">Two-step login</h2>
      <p class="card-description">
        @if (status().enabled) {
          On. When you sign in, we ask for a code from your phone. {{ status().backupCodesLeft }} backup codes left.
        } @else {
          After you sign in, we also ask for a code from an app on your phone. A stolen password is then not enough.
        }
      </p>
    </div>
    <div class="card-content">
      @if (backupCodes().length) {
        <div class="space-y-4">
          <p class="text-sm">
            <strong>Save these backup codes now.</strong> We cannot show them again. Each one works once when you do not have your
            phone. Without phone and codes you cannot sign in anymore.
          </p>
          <ul class="grid gap-2 rounded-xl bg-secondary p-4 font-mono text-sm sm:grid-cols-2">
            @for (code of backupCodes(); track code) {
              <li>{{ code }}</li>
            }
          </ul>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="btn btn-outline" (click)="copy()">Copy</button>
            <button type="button" class="btn btn-primary" (click)="backupCodes.set([])">I have saved them</button>
          </div>
        </div>
      } @else if (status().enabled) {
        <form class="space-y-4" (submit)="codeForm.submit($event, disable.mutate)">
          <app-field label="Code from the app" [error]="codeForm.error(codeForm.fields.code)">
            <input class="input" autocomplete="one-time-code" [formField]="codeForm.fields.code" />
          </app-field>
          <button type="submit" class="btn btn-outline" [disabled]="disable.isPending()">Switch off</button>
        </form>
      } @else if (setup(); as s) {
        <div class="space-y-4">
          <p class="text-sm">
            1. Scan this picture with an authenticator app, for example Google Authenticator or the passwords app of your phone.
          </p>
          <img [src]="s.qrCode" alt="QR code for your authenticator app" class="size-52 rounded-xl border" />
          <p class="text-sm text-muted-foreground">
            You cannot scan it? <a class="underline underline-offset-4" [href]="s.link">Open the app on this phone</a> or type this key:
            <span class="mt-1 block break-words font-mono text-foreground">{{ key() }}</span>
          </p>
          <form class="space-y-4" (submit)="codeForm.submit($event, enable.mutate)">
            <p class="text-sm">2. Type the 6 digits that the app shows.</p>
            <app-field label="Code from the app" [error]="codeForm.error(codeForm.fields.code)">
              <input class="input" inputmode="numeric" autocomplete="one-time-code" [formField]="codeForm.fields.code" />
            </app-field>
            <button type="submit" class="btn btn-primary" [disabled]="enable.isPending()">Switch on</button>
          </form>
        </div>
      } @else {
        <form class="space-y-4" (submit)="passwordForm.submit($event, start.mutate)">
          @if (hasPassword()) {
            <app-field label="Your password">
              <input class="input" type="password" autocomplete="current-password" [formField]="passwordForm.fields.password" />
            </app-field>
          }
          <button type="submit" class="btn btn-primary" [disabled]="start.isPending()">Set up</button>
        </form>
      }
    </div>
  `,
})
export class TwoStepCard {
  readonly status = input.required<TwoStepStatus>();
  readonly hasPassword = input.required<boolean>();

  protected readonly setup = signal<TwoStepSetup | undefined>(undefined);
  protected readonly backupCodes = signal<string[]>([]);
  protected readonly key = computed(() => this.setup()?.secret.replace(/(.{4})(?=.)/g, "$1 "));
  protected readonly passwordForm = zodForm(z.object({ password: z.string() }), { password: "" });
  protected readonly codeForm = zodForm(CodeSchema, { code: "" });

  protected readonly start = injectChange({
    send: ({ password }: { password: string }) => setUpTwoStep(password || undefined),
    done: () => "Now scan the picture with your app",
    failed: "Could not start",
    then: (setup) => {
      this.setup.set(setup);
      this.passwordForm.reset({ password: "" });
    },
  });
  protected readonly enable = injectChange({
    send: ({ code }: z.infer<typeof CodeSchema>) => enableTwoStep(code),
    done: () => "Two-step login is on",
    failed: "Could not switch it on",
    reload: [["two-step"]],
    then: (codes) => {
      this.backupCodes.set(codes);
      this.setup.set(undefined);
      this.codeForm.reset({ code: "" });
    },
  });
  protected readonly disable = injectChange({
    send: ({ code }: z.infer<typeof CodeSchema>) => disableTwoStep(code),
    done: () => "Two-step login is off",
    failed: "Could not switch it off",
    reload: [["two-step"]],
    then: () => this.codeForm.reset({ code: "" }),
  });

  protected copy() {
    navigator.clipboard.writeText(this.backupCodes().join("\n")).then(
      () => toast.success("Backup codes copied"),
      () => toast.error("Could not copy. Please write them down."),
    );
  }
}
