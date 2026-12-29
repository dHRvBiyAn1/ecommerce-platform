import { Component, ElementRef, computed, effect, inject, input, linkedSignal, output, signal, viewChild } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { LucideSearch } from "@lucide/angular";
import { injectQuery, keepPreviousData } from "@tanstack/angular-query";
import { suggestProducts } from "@/api/products";
import { ProductArt } from "@/components/product-art";
import { formatMoney } from "@/lib/utils";

let nextId = 0;

/** The shop's search field. It suggests products while the shopper types. */
@Component({
  selector: "app-product-search",
  imports: [LucideSearch, ProductArt, RouterLink],
  host: { class: "relative block", "(focusout)": "$any($event.relatedTarget)?.closest('#' + id) || open.set(false)" },
  template: `
    <form role="search" class="relative" (submit)="search($event)">
      <svg
        lucideSearch
        class="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      ></svg>
      <input
        #box
        class="input rounded-full border-transparent bg-secondary pl-10"
        [class.pr-12]="shortcut()"
        role="combobox"
        aria-label="Search products"
        aria-autocomplete="list"
        autocomplete="off"
        maxlength="100"
        placeholder="Search products…"
        [attr.aria-keyshortcuts]="shortcut() ? 'Meta+K Control+K' : null"
        [attr.aria-expanded]="found().length > 0"
        [attr.aria-controls]="found().length ? id : null"
        [attr.aria-activedescendant]="active() < 0 ? null : id + '-' + active()"
        [value]="typed()"
        (input)="typed.set($any($event.target).value); open.set(true); active.set(-1)"
        (keydown.arrowdown)="move($event, 1)"
        (keydown.arrowup)="move($event, -1)"
        (keydown.escape)="close($event)"
      />
      @if (shortcut()) {
        <kbd
          class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border bg-background px-1.5 py-0.5 font-sans text-[10px] text-muted-foreground"
          >{{ shortcut() }}</kbd
        >
      }
    </form>
    @if (found().length) {
      <div
        role="listbox"
        aria-label="Suggestions"
        class="absolute inset-x-0 top-full z-50 mt-2 rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-lg duration-150 animate-in fade-in"
        [id]="id"
        (mousedown)="$event.preventDefault()"
      >
        @for (p of found(); track p.id) {
          <a
            role="option"
            tabindex="-1"
            [routerLink]="['/products', p.id]"
            class="flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 text-sm hover:bg-secondary"
            [class.bg-secondary]="$index === active()"
            [id]="id + '-' + $index"
            [attr.aria-selected]="$index === active()"
            (click)="leave()"
          >
            <app-product-art
              [seed]="p.sku || p.id"
              [category]="p.categoryId"
              [imageUrl]="p.imageUrls?.[0]"
              class="size-9 shrink-0 !rounded-lg"
              aria-hidden="true"
            />
            <span class="min-w-0 flex-1 truncate">{{ p.name }}</span>&ngsp;
            <span class="tabular-nums text-muted-foreground">{{ formatMoney(p.price) }}</span>
          </a>
        }
      </div>
    }
  `,
})
export class ProductSearch {
  /** The keys that jump here, as text. */
  readonly shortcut = input<string>();
  /** The shopper goes to another page. */
  readonly left = output();

  private readonly router = inject(Router);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>("box");
  protected readonly id = `suggestions-${nextId++}`;
  protected readonly formatMoney = formatMoney;

  protected readonly typed = signal("");
  protected readonly open = signal(false);
  /** What was typed when the shopper paused. */
  private readonly asked = signal("");
  private readonly result = injectQuery(() => ({
    queryKey: ["suggestions", this.asked()],
    queryFn: () => suggestProducts(this.asked()),
    enabled: this.asked().length > 1,
    placeholderData: keepPreviousData,
    retry: false,
  }));
  protected readonly found = computed(() =>
    this.open() && this.typed().trim().length > 1 ? (this.result.data() ?? []) : [],
  );
  /** The suggestion the arrow keys are on, or -1. */
  protected readonly active = linkedSignal({ source: this.found, computation: () => -1 });

  constructor() {
    effect((onCleanup) => {
      const text = this.typed().trim();
      const pause = setTimeout(() => this.asked.set(text), 200);
      onCleanup(() => clearTimeout(pause));
    });
  }

  focus() {
    this.box().nativeElement.focus();
  }

  protected move(event: Event, step: number) {
    const count = this.found().length;
    if (!count) return;
    event.preventDefault();
    const from = this.active() < 0 && step < 0 ? 0 : this.active();
    this.active.set((from + step + count) % count);
  }

  /** Only the list closes, not the menu around it. */
  protected close(event: Event) {
    if (!this.found().length) return;
    event.preventDefault();
    event.stopPropagation();
    this.open.set(false);
  }

  protected leave() {
    this.open.set(false);
    this.left.emit();
  }

  protected search(event: Event) {
    event.preventDefault();
    const chosen = this.found()[this.active()];
    const keyword = this.typed().trim();
    if (chosen) this.go(["/products", chosen.id]);
    else if (keyword) this.go(["/products"], { keyword });
  }

  private go(path: string[], queryParams?: Record<string, string>) {
    this.leave();
    void this.router.navigate(path, { queryParams });
  }
}
