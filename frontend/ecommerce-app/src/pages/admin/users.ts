import { Component, computed, linkedSignal, signal } from "@angular/core";
import { injectQuery } from "@tanstack/angular-query";
import { listAdminUsers, listRoles, setUserActive, setUserRoles } from "@/api/admin";
import type { UserProfile } from "@/api/types";
import { type Column, DataTable, TableRow } from "@/components/data-table";
import { Dialog } from "@/components/dialog";
import { Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { formatDate } from "@/lib/utils";

@Component({
  selector: "app-admin-users",
  imports: [DataTable, Dialog, Spinner, TableRow],
  template: `
    <div class="space-y-8">
      <header>
        <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Operations</p>
        <h1 class="mt-2 font-display text-3xl font-semibold tracking-tight">Users</h1>
      </header>

      @if (result.isLoading()) {
        <app-spinner />
      } @else if (users().length === 0) {
        <div class="card p-10 text-center text-sm text-muted-foreground">No users yet.</div>
      } @else {
        <app-data-table
          [columns]="columns"
          [searchBy]="email"
          searchPlaceholder="Search by email…"
          emptyText="No users match your search."
        >
          <ng-template [appRow]="users()" let-u>
            <td>
              <div class="font-medium">{{ u.email }}</div>
              <div class="text-[11px] text-muted-foreground">{{ u.id.slice(0, 8) }}…</div>
            </td>
            <td>{{ u.displayName ?? "—" }}</td>
            <td>
              <div class="flex flex-wrap gap-1">
                @for (role of u.roles; track role) {
                  <div class="badge badge-outline text-[10px]">{{ short(role) }}</div>
                }
              </div>
            </td>
            <td>
              <div class="badge" [class]="u.active ? 'badge-success' : 'badge-secondary'">
                {{ u.active ? "Active" : "Disabled" }}
              </div>
            </td>
            <td class="text-xs text-muted-foreground">{{ formatDate(u.createdAt) }}</td>
            <td>
              <div class="inline-flex items-center gap-2">
                <button type="button" class="btn btn-outline btn-sm" (click)="editing.set(u)">Edit roles</button>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  [disabled]="toggle.isPending()"
                  (click)="toggle.mutate(u)"
                >
                  {{ u.active ? "Disable" : "Enable" }}
                </button>
              </div>
            </td>
          </ng-template>
        </app-data-table>
      }
    </div>

    <dialog
      appDialog
      class="dialog"
      aria-label="Edit roles"
      [open]="!!editing()"
      (openChange)="$event || editing.set(null)"
    >
      @if (editing(); as user) {
        <div class="space-y-1.5">
          <h2 class="font-display text-lg font-semibold leading-none tracking-tight">Edit roles · {{ user.email }}</h2>
          <p class="text-sm text-muted-foreground">
            Pick which roles this user has. Permissions are derived from roles.
          </p>
        </div>

        <div class="space-y-2 py-2">
          @for (role of roles.data(); track role.name) {
            <label class="flex cursor-pointer items-center gap-3 rounded-md border p-3 hover:bg-secondary/40">
              <input
                type="checkbox"
                class="h-4 w-4"
                [checked]="selected().includes(role.name)"
                (change)="toggleRole(role.name)"
              />
              <span class="text-sm font-medium">{{ short(role.name) }}</span>
              <span class="ml-auto text-[11px] text-muted-foreground">{{ role.name }}</span>
            </label>
          } @empty {
            <p class="text-sm text-muted-foreground">No roles available.</p>
          }
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button type="button" class="btn btn-ghost" [disabled]="save.isPending()" (click)="editing.set(null)">
            Cancel
          </button>
          <button
            type="button"
            class="btn btn-accent"
            [disabled]="save.isPending() || selected().length === 0"
            (click)="save.mutate({ id: user.id, roles: selected() })"
          >
            @if (save.isPending()) {
              <app-spinner />
            } @else {
              Save
            }
          </button>
        </div>
      }
    </dialog>
  `,
})
export class AdminUsersPage {
  protected readonly formatDate = formatDate;
  protected readonly short = (role: string) => role.replace(/^ROLE_/, "");
  protected readonly email = (u: UserProfile) => u.email;
  protected readonly columns: Column<UserProfile>[] = [
    { label: "Email", value: this.email },
    { label: "Name", value: (u) => u.displayName },
    { label: "Roles", value: (u) => u.roles.join(", ") },
    { label: "Status", value: (u) => u.active },
    { label: "Joined", value: (u) => u.createdAt },
    { label: "" },
  ];

  protected readonly result = injectQuery(() => ({
    queryKey: ["admin", "users"],
    queryFn: () => listAdminUsers(0, 200),
  }));
  protected readonly users = computed(() => this.result.data()?.content ?? []);
  protected readonly roles = injectQuery(() => ({ queryKey: ["admin", "roles"], queryFn: listRoles }));

  protected readonly editing = signal<UserProfile | null>(null);
  protected readonly selected = linkedSignal(() => this.editing()?.roles ?? []);

  protected readonly toggle = injectChange({
    send: (u: UserProfile) => setUserActive(u.id, !u.active),
    done: (u) => `${u.email} ${u.active ? "activated" : "deactivated"}`,
    failed: "Failed",
    reload: [["admin", "users"]],
  });
  protected readonly save = injectChange({
    send: ({ id, roles }: { id: string; roles: string[] }) => setUserRoles(id, roles),
    done: (u) => `Updated roles for ${u.email}`,
    failed: "Failed",
    reload: [["admin", "users"]],
    then: () => this.editing.set(null),
  });

  protected toggleRole(role: string) {
    this.selected.update((all) => (all.includes(role) ? all.filter((r) => r !== role) : [...all, role]));
  }
}
