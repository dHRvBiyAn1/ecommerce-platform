import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from "@angular/cdk/menu";
import { Component, input, linkedSignal, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideBan, LucideCircleCheck, LucideEllipsis, LucideMail, LucideShieldCheck, LucideUserRound } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { listRoles, setUserActive, setUserRoles } from "@/api/admin";
import type { UserProfile } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { injectChange } from "@/lib/change";
import { statusLabel } from "@/lib/utils";

/** What an admin can do with an account. */
@Component({
  selector: "app-customer-menu",
  imports: [
    CdkMenu,
    CdkMenuItem,
    CdkMenuTrigger,
    Dialog,
    LucideBan,
    LucideCircleCheck,
    LucideEllipsis,
    LucideMail,
    LucideShieldCheck,
    LucideUserRound,
    RouterLink,
  ],
  template: `
    @let u = user();
    <button
      type="button"
      class="btn btn-ghost size-8 p-0 text-muted-foreground"
      [attr.aria-label]="'Actions for ' + u.email"
      [cdkMenuTriggerFor]="actions"
    >
      <svg lucideEllipsis></svg>
    </button>
    <ng-template #actions>
      <div cdkMenu class="menu w-44">
        <a cdkMenuItem class="menu-item" [routerLink]="['/admin/users', u.id]"><svg lucideUserRound class="size-4"></svg> Open</a>
        <a cdkMenuItem class="menu-item" [href]="'mailto:' + u.email"><svg lucideMail class="size-4"></svg> Send email</a>
        <button type="button" cdkMenuItem class="menu-item" (cdkMenuItemTriggered)="open.set(true)">
          <svg lucideShieldCheck class="size-4"></svg> Edit roles
        </button>
        <button type="button" cdkMenuItem class="menu-item" (cdkMenuItemTriggered)="toggle.mutate(u)">
          @if (u.active) {
            <svg lucideBan class="size-4"></svg> Disable account
          } @else {
            <svg lucideCircleCheck class="size-4"></svg> Enable account
          }
        </button>
      </div>
    </ng-template>

    <dialog appDialog class="dialog" aria-label="Edit roles" [(open)]="open">
      @if (open()) {
        <div>
          <h2 class="pr-6 text-lg font-semibold">Edit roles</h2>
          <p class="text-sm text-muted-foreground">{{ u.email }}. The roles decide what this person can open and change.</p>
        </div>
        <div class="space-y-2">
          @for (role of roles.data(); track role.name) {
            <label class="flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-medium hover:bg-secondary/60">
              <input type="checkbox" class="check" [checked]="selected().includes(role.name)" (change)="pick(role.name)" />
              {{ short(role.name) }}
            </label>
          } @empty {
            <p class="text-sm text-muted-foreground">No roles available.</p>
          }
        </div>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-outline" (click)="open.set(false)">Cancel</button>
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="save.isPending() || selected().length === 0"
            (click)="save.mutate(selected())"
          >
            Save
          </button>
        </div>
      }
    </dialog>
  `,
})
export class CustomerMenu {
  readonly user = input.required<UserProfile>();
  protected readonly open = signal(false);
  protected readonly short = (role: string) => statusLabel(role.replace(/^ROLE_/, ""));

  protected readonly roles = injectQuery(() => ({
    queryKey: ["admin", "roles"],
    queryFn: listRoles,
    enabled: this.open(),
  }));
  protected readonly selected = linkedSignal(() => (this.open() ? this.user().roles : []));

  protected readonly toggle = injectChange({
    send: (u: UserProfile) => setUserActive(u.id, !u.active),
    done: (u) => `${u.email} ${u.active ? "can sign in again" : "cannot sign in any more"}`,
    failed: "Failed",
    reload: [["admin", "users"]],
  });
  protected readonly save = injectChange({
    send: (roles: string[]) => setUserRoles(this.user().id, roles),
    done: (u) => `Updated roles for ${u.email}`,
    failed: "Failed",
    reload: [["admin", "users"]],
    then: () => this.open.set(false),
  });

  protected pick(role: string) {
    this.selected.update((all) => (all.includes(role) ? all.filter((r) => r !== role) : [...all, role]));
  }
}
