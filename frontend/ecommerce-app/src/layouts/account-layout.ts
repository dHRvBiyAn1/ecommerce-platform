import { Component, computed } from "@angular/core";
import { RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import {
  LucideBell,
  LucideDynamicIcon,
  LucideHeart,
  LucideLogOut,
  LucidePackage,
  LucideStore,
  LucideUserRound,
} from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { unreadCount } from "@/api/notifications";
import { injectSignOut } from "@/lib/sign-out";
import { initials } from "@/lib/utils";
import { auth } from "@/stores/auth";
import { saved } from "@/stores/saved";

/** The pages of a customer, with their menu: at the side, or on top on a phone. */
@Component({
  selector: "app-account-layout",
  imports: [LucideDynamicIcon, LucideLogOut, RouterLink, RouterLinkActive, RouterOutlet],
  template: `
    <div class="container grid gap-6 pt-6 md:grid-cols-[14rem_1fr] md:gap-12 md:pt-10">
      <aside class="min-w-0">
        <div class="md:sticky md:top-24">
          <div class="flex items-center gap-3">
            @if (auth.user()?.imageUrl; as image) {
              <img [src]="image" alt="" class="size-11 rounded-full object-cover" />
            } @else {
              <span class="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{{
                initials(auth.user()?.displayName ?? auth.user()?.email)
              }}</span>
            }
            <div class="min-w-0">
              <p class="truncate font-medium">{{ auth.user()?.displayName ?? "Your account" }}</p>
              <p class="truncate text-xs text-muted-foreground">{{ auth.user()?.email }}</p>
            </div>
          </div>
          <nav aria-label="Account" class="-mx-6 mt-5 flex gap-1 overflow-x-auto px-6 md:mx-0 md:flex-col md:px-0">
            @for (link of links(); track link.path) {
              <a
                [routerLink]="link.path"
                routerLinkActive="bg-secondary font-medium !text-foreground"
                ariaCurrentWhenActive="page"
                class="flex h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full px-4 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <svg [lucideIcon]="link.icon" class="size-4 shrink-0"></svg> {{ link.label }}
                @if (link.count) {
                  <span class="badge badge-accent ml-auto px-2 text-[11px]">{{ link.count }}</span>
                }
              </a>
            }
            <button
              type="button"
              class="flex h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-full px-4 text-sm text-muted-foreground transition-colors hover:text-foreground"
              (click)="signOut('/')"
            >
              <svg lucideLogOut class="size-4 shrink-0"></svg> Sign out
            </button>
          </nav>
        </div>
      </aside>
      <div class="min-w-0"><router-outlet /></div>
    </div>
  `,
})
export class AccountLayout {
  protected readonly auth = auth;
  protected readonly initials = initials;
  protected readonly signOut = injectSignOut();
  private readonly unread = injectQuery(() => ({ queryKey: ["notifications-unread"], queryFn: unreadCount }));

  protected readonly links = computed(() => [
    { path: "/account/orders", label: "Orders", icon: LucidePackage, count: 0 },
    // Sellers do not shop.
    ...(auth.isSeller()
      ? []
      : [{ path: "/account/saved", label: "Saved products", icon: LucideHeart, count: saved.items().length }]),
    { path: "/account/notifications", label: "Notifications", icon: LucideBell, count: this.unread.data() ?? 0 },
    { path: "/account/profile", label: "Profile", icon: LucideUserRound, count: 0 },
    auth.isSeller()
      ? { path: "/admin", label: "Seller area", icon: LucideStore, count: 0 }
      : { path: "/account/become-seller", label: "Become a seller", icon: LucideStore, count: 0 },
  ]);
}
