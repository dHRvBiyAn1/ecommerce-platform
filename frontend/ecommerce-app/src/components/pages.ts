import { Component, computed, input, output } from "@angular/core";
import { LucideChevronLeft, LucideChevronRight } from "@lucide/angular";

/** The page numbers to show, from 0. A gap is null: 1 2 3 … 9. */
export function pageNumbers(current: number, total: number): (number | null)[] {
  const last = total - 1;
  const near = Math.min(Math.max(current, 2), Math.max(last - 2, 2));
  const shown = Array.from({ length: total }, (_, i) => i).filter(
    (i) => total <= 5 || i === 0 || i === last || Math.abs(i - near) <= (near === current ? 1 : 2),
  );
  return shown.flatMap((page, i) => (i > 0 && page - shown[i - 1] > 1 ? [null, page] : [page]));
}

@Component({
  selector: "app-pages",
  imports: [LucideChevronLeft, LucideChevronRight],
  host: { role: "navigation", "aria-label": "Pages", class: "flex items-center gap-1" },
  template: `
    <button
      type="button"
      class="btn btn-outline size-8 p-0"
      aria-label="Previous page"
      [disabled]="page() === 0"
      (click)="go.emit(page() - 1)"
    >
      <svg lucideChevronLeft></svg>
    </button>
    @for (n of numbers(); track $index) {
      @if (n === null) {
        <span class="w-6 text-center text-xs text-muted-foreground">…</span>
      } @else {
        <button
          type="button"
          class="btn size-8 p-0 text-xs tabular-nums"
          [class]="n === page() ? 'btn-primary' : 'btn-ghost'"
          [attr.aria-label]="'Page ' + (n + 1)"
          [attr.aria-current]="n === page() ? 'page' : null"
          (click)="go.emit(n)"
        >
          {{ n + 1 }}
        </button>
      }
    }
    <button
      type="button"
      class="btn btn-outline size-8 p-0"
      aria-label="Next page"
      [disabled]="page() + 1 >= total()"
      (click)="go.emit(page() + 1)"
    >
      <svg lucideChevronRight></svg>
    </button>
  `,
})
export class Pages {
  /** From 0. */
  readonly page = input.required<number>();
  readonly total = input.required<number>();
  readonly go = output<number>();
  protected readonly numbers = computed(() => pageNumbers(this.page(), this.total()));
}
