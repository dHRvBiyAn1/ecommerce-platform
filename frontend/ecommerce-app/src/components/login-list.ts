import { Component, computed, input } from "@angular/core";
import { LucideMonitorSmartphone } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { endSession, endSessions, listSessions } from "@/api/auth";
import { browserName } from "@/lib/browser-name";
import { injectChange } from "@/lib/change";
import { formatDate } from "@/lib/utils";

/** Where somebody is signed in. Without a user id these are the reader's own logins. */
@Component({
  selector: "app-login-list",
  imports: [LucideMonitorSmartphone],
  host: { class: "block text-sm" },
  template: `
    @if (sessions.isLoading()) {
      <div class="space-y-3" role="status" aria-label="Loading">
        <div class="skeleton h-10"></div>
        <div class="skeleton h-10"></div>
      </div>
    } @else if (sessions.isError()) {
      <p class="text-muted-foreground" role="alert">The devices did not load.</p>
    } @else {
      <ul class="divide-y">
        @for (s of sessions.data(); track s.id) {
          @let name = browserName(s.userAgent);
          <li class="flex items-center gap-3 py-3 first:pt-0">
            <svg lucideMonitorSmartphone class="size-4 shrink-0 text-muted-foreground"></svg>
            <div class="min-w-0 flex-1">
              <p class="font-medium">
                {{ name }}
                @if (s.current) {
                  <span class="badge badge-success ml-1">This device</span>
                }
              </p>
              <p class="text-xs text-muted-foreground">Last used {{ formatDate(s.lastUsedAt) }}</p>
            </div>
            @if (!s.current) {
              <button
                type="button"
                class="btn btn-outline btn-sm"
                [attr.aria-label]="'Sign out ' + name"
                [disabled]="end.isPending()"
                (click)="end.mutate(s.id)"
              >
                Sign out
              </button>
            }
          </li>
        } @empty {
          <li class="text-muted-foreground">Not signed in anywhere.</li>
        }
      </ul>
      @if (canEndMany()) {
        <button type="button" class="btn btn-outline btn-sm mt-3" [disabled]="endMany.isPending()" (click)="endMany.mutate(undefined)">
          {{ userId() ? "Sign out everywhere" : "Sign out all other devices" }}
        </button>
      }
    }
  `,
})
export class LoginList {
  readonly userId = input<string>();
  protected readonly browserName = browserName;
  protected readonly formatDate = formatDate;

  protected readonly sessions = injectQuery(() => ({
    // Under the user for an admin, so that blocking somebody loads this again.
    queryKey: this.userId() ? ["admin", "users", this.userId(), "sessions"] : ["sessions"],
    queryFn: () => listSessions(this.userId()),
  }));
  protected readonly canEndMany = computed(() => this.sessions.data()?.some((s) => this.userId() || !s.current));

  protected readonly end = injectChange({
    send: (id: string) => endSession(id, this.userId()),
    done: () => "Device signed out",
    failed: "Could not sign out this device",
    reload: [["sessions"], ["admin", "users"]],
  });
  protected readonly endMany = injectChange({
    send: () => endSessions(this.userId()),
    done: () => "Devices signed out",
    failed: "Could not sign out the devices",
    reload: [["sessions"], ["admin", "users"]],
  });
}
