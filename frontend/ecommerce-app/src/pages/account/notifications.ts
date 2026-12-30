import { Component, computed, inject } from "@angular/core";
import { LucideBell, LucideCheck } from "@lucide/angular";
import { QueryClient, injectMutation, injectQuery } from "@tanstack/angular-query";
import { listMyNotifications, markRead, unreadCount } from "@/api/notifications";
import { seo } from "@/lib/seo";
import { formatDate } from "@/lib/utils";

@Component({
  selector: "app-notifications",
  imports: [LucideBell, LucideCheck],
  template: `
    <h1 class="text-3xl font-semibold">
      Notifications
      @if (unread.data()) {
        <span class="text-sm font-normal tracking-normal text-muted-foreground">{{ unread.data() }} unread</span>
      }
    </h1>
    @if (result.isLoading()) {
      <div class="mt-6 space-y-6" role="status" aria-label="Loading">
        @for (row of [1, 2, 3]; track row) {
          <div class="flex gap-4">
            <div class="skeleton size-10 shrink-0 rounded-full"></div>
            <div class="flex-1 space-y-2">
              <div class="skeleton h-5 w-1/3"></div>
              <div class="skeleton h-4 w-2/3"></div>
            </div>
          </div>
        }
      </div>
    } @else {
      <ul class="stagger mt-6 divide-y border-y">
        @for (n of notifications(); track n.id) {
          @let read = n.status === "READ";
          <li class="flex items-start gap-4 py-5">
            <span
              class="grid size-10 shrink-0 place-items-center rounded-full"
              [class]="read ? 'bg-secondary text-muted-foreground' : 'bg-accent text-accent-foreground'"
            >
              <svg lucideBell class="size-4"></svg>
            </span>
            <div class="min-w-0 flex-1">
              <h2 class="text-base font-medium tracking-normal">{{ n.subject }}</h2>
              <p class="mt-1 whitespace-pre-line break-words text-sm text-muted-foreground">{{ n.body }}</p>
              <p class="mt-2 text-xs text-muted-foreground">{{ formatDate(n.createdAt) }}</p>
            </div>
            @if (!read) {
              <button
                type="button"
                class="btn btn-outline btn-sm"
                [attr.aria-label]="'Mark as read: ' + n.subject"
                (click)="markRead.mutate(n.id)"
              >
                <svg lucideCheck></svg> <span class="hidden sm:inline">Mark read</span>
              </button>
            }
          </li>
        } @empty {
          <li class="p-10 text-center">
            <svg lucideBell class="mx-auto size-6 text-muted-foreground"></svg>
            <p class="mt-3 font-medium">Nothing new</p>
            <p class="mt-1 text-sm text-muted-foreground">Order updates show up here.</p>
          </li>
        }
      </ul>
    }
  `,
})
export class NotificationsPage {
  private readonly client = inject(QueryClient);
  protected readonly formatDate = formatDate;

  protected readonly result = injectQuery(() => ({
    queryKey: ["notifications"],
    queryFn: () => listMyNotifications(0, 50),
    refetchInterval: 30_000,
  }));
  protected readonly notifications = computed(() => this.result.data()?.content ?? []);
  protected readonly unread = injectQuery(() => ({ queryKey: ["notifications-unread"], queryFn: unreadCount }));

  constructor() {
    seo({ title: "Notifications", noindex: true });
  }

  protected readonly markRead = injectMutation(() => ({
    mutationFn: markRead,
    onSuccess: () => {
      void this.client.invalidateQueries({ queryKey: ["notifications"] });
      void this.client.invalidateQueries({ queryKey: ["notifications-unread"] });
    },
  }));
}
