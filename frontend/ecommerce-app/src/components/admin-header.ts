import { Component, ElementRef, inject, input, viewChild } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { LucideBell, LucideChevronRight, LucideSearch } from "@lucide/angular";
import { ThemeToggle } from "@/components/theme-toggle";

/** The bar on top of an admin page: where you are, search, and the buttons of the page. */
@Component({
  selector: "app-admin-header",
  imports: [LucideBell, LucideChevronRight, LucideSearch, RouterLink, ThemeToggle],
  host: {
    class:
      "sticky top-0 z-20 -mx-4 -mt-4 mb-4 flex min-h-16 flex-wrap items-center gap-x-2 gap-y-3 border-b bg-background/95 px-4 py-3 backdrop-blur lg:-mx-6 lg:-mt-6 lg:mb-6 lg:px-6",
    "(document:keydown.meta.k)": "focusSearch($event)",
    "(document:keydown.control.k)": "focusSearch($event)",
  },
  template: `
    <div class="mr-auto min-w-0">
      <nav class="flex items-center gap-1.5 text-xs text-muted-foreground" aria-label="Breadcrumb">
        @if (parent(); as up) {
          <a [routerLink]="up.link" class="hover:text-foreground">{{ up.label }}</a>
        } @else {
          <a routerLink="/admin" class="hover:text-foreground">Étoile</a>
        }
        <svg lucideChevronRight class="size-3"></svg>
        <span class="truncate" aria-current="page">{{ title() }}</span>
      </nav>
      <div class="flex items-center gap-2">
        <h1 class="truncate text-lg font-semibold tracking-tight">{{ title() }}</h1>
        <ng-content select="[badge]" />
      </div>
    </div>
    <form role="search" class="relative hidden w-60 xl:block" (submit)="search($event)">
      <svg
        lucideSearch
        class="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      ></svg>
      <input
        #box
        name="q"
        class="input h-9 rounded-full border-transparent bg-secondary pl-10 pr-12"
        placeholder="Search products…"
        aria-label="Search products"
        aria-keyshortcuts="Meta+K Control+K"
      />
      <kbd
        class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border bg-background px-1.5 py-0.5 font-sans text-[10px] text-muted-foreground"
        >{{ shortcut }}</kbd
      >
    </form>
    <app-theme-toggle />
    <a routerLink="/account/notifications" class="btn btn-ghost btn-icon" aria-label="Notifications"><svg lucideBell></svg></a>
    <ng-content />
  `,
})
export class AdminHeader {
  private readonly router = inject(Router);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>("box");

  readonly title = input.required<string>();
  /** The list this page belongs to. */
  readonly parent = input<{ label: string; link: string }>();
  protected readonly shortcut = navigator.platform.startsWith("Mac") ? "⌘K" : "Ctrl K";

  protected focusSearch(event: Event) {
    event.preventDefault();
    this.box().nativeElement.focus();
  }

  protected search(event: Event) {
    event.preventDefault();
    const q = this.box().nativeElement.value.trim();
    void this.router.navigate(["/admin/products"], { queryParams: { q: q || null } });
  }
}
