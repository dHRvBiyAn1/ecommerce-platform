import { Component, computed, inject } from "@angular/core";
import { LucideBell, LucideCheck } from "@lucide/angular";
import { QueryClient, injectMutation, injectQuery } from "@tanstack/angular-query";
import { listMyNotifications, markRead, unreadCount } from "@/api/notifications";
import { Spinner } from "@/components/spinner";
import { formatDate } from "@/lib/utils";

@Component({
  selector: "app-notifications",
  imports: [LucideBell, LucideCheck, Spinner],
  template: `
    <div class="container py-12">
      <header class="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Account</p>
          <h1 class="mt-2 font-display text-4xl font-semibold tracking-tight">Notifications</h1>
        </div>
        @if (unread.data()) {
          <div class="badge badge-accent">{{ unread.data() }} unread</div>
        }
      </header>

      @if (result.isLoading()) {
        <app-spinner label="Loading…" />
      } @else if (notifications().length === 0) {
        <div class="card p-10 text-center">
          <svg lucideBell class="mx-auto h-8 w-8 text-muted-foreground"></svg>
          <p class="mt-4 font-display text-lg">All caught up.</p>
        </div>
      } @else {
        <ul class="space-y-3">
          @for (n of notifications(); track n.id) {
            @let read = n.status === "READ";
            <li class="card flex items-start gap-3 p-4">
              <div
                class="mt-1 grid h-8 w-8 place-items-center rounded-full"
                [class]="read ? 'bg-secondary' : 'bg-accent/15 text-accent'"
              >
                <svg lucideBell class="h-4 w-4"></svg>
              </div>
              <div class="flex-1">
                <div class="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 class="font-display text-base font-semibold tracking-tight">{{ n.subject }}</h3>
                  <span class="text-xs text-muted-foreground">{{ formatDate(n.createdAt) }}</span>
                </div>
                <p class="mt-1 whitespace-pre-line text-sm text-muted-foreground">{{ n.body }}</p>
                <div class="mt-2 flex items-center gap-2">
                  <div class="badge badge-outline">{{ n.category }}</div>
                  <div class="badge" [class]="read ? 'badge-secondary' : 'badge-info'">{{ n.status }}</div>
                </div>
              </div>
              @if (!read) {
                <button type="button" class="btn btn-ghost btn-sm" (click)="markRead.mutate(n.id)">
                  <svg lucideCheck></svg> Mark read
                </button>
              }
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class NotificationsPage {
  private readonly client = inject(QueryClient);
  protected readonly formatDate = formatDate;

  protected readonly result = injectQuery(() => ({
    queryKey: ["notifications"],
    queryFn: () => listMyNotifications(0, 50),
  }));
  protected readonly notifications = computed(() => this.result.data()?.content ?? []);
  protected readonly unread = injectQuery(() => ({ queryKey: ["notifications-unread"], queryFn: unreadCount }));

  protected readonly markRead = injectMutation(() => ({
    mutationFn: markRead,
    onSuccess: () => {
      void this.client.invalidateQueries({ queryKey: ["notifications"] });
      void this.client.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  }));
}
