import { CdkScrollable } from "@angular/cdk/scrolling";
import { NgTemplateOutlet } from "@angular/common";
import {
  Component,
  Directive,
  ElementRef,
  TemplateRef,
  computed,
  contentChild,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  signal,
  viewChild,
} from "@angular/core";
import { LucideArrowUpDown, LucideChevronDown, LucideChevronUp, LucideSearch } from "@lucide/angular";
import { Pages } from "@/components/pages";

const PAGE_SIZE = 20;

/**
 * A card that ends at the bottom of the window from a tablet on, so that only its rows scroll. The admin layout gives
 * pages with such a card the height of the window. In a low window the card takes all of it, and what stood above goes below.
 */
export const FIXED_TABLE =
  "fixed-table card overflow-clip md:flex md:min-h-0 md:flex-col [@media(min-width:768px)_and_(max-width:1023px)_and_(max-height:639px)]:max-h-[calc(100dvh-12.25rem)] [@media(min-width:1024px)_and_(max-height:639px)]:max-h-[calc(100dvh-8.25rem)]";
export const FIXED_ROWS =
  "block overflow-x-auto scroll-pt-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:min-h-0 md:overflow-y-auto";
export const FIXED_HEAD =
  "border-y bg-[color-mix(in_srgb,hsl(var(--secondary))_60%,hsl(var(--card)))] text-left text-[11px] uppercase tracking-wide text-muted-foreground md:sticky md:-top-px md:z-10 md:shadow-[inset_0_-1px_hsl(var(--border))] [&_th]:whitespace-nowrap";
/** On a phone the page scrolls, and this stays above the menu at the bottom. */
export const FIXED_FOOT =
  "relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t bg-card p-4 text-xs text-muted-foreground max-md:sticky max-md:bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] max-md:py-3 max-sm:gap-2 max-sm:[&_app-pages]:gap-0";

/** Shows the first rows again, after another page, search or order. */
export function backToTop(rows: HTMLElement) {
  rows.scrollTop = 0;
  if (rows.getBoundingClientRect().top < 0) rows.parentElement!.scrollIntoView();
}

export interface Column<T> {
  label: string;
  /** What to sort by. A column without it cannot be sorted. */
  value?: (row: T) => string | number | boolean | null | undefined;
  right?: boolean;
  /** Not on a phone. The cell needs the class max-md:hidden too. */
  wide?: boolean;
}

/** The rows of an app-data-table, and the cells of one row: `<ng-template [appRow]="rows()" let-row>`. */
@Directive({ selector: "ng-template[appRow]" })
export class TableRow<T> {
  readonly appRow = input.required<T[]>();
  readonly template = inject<TemplateRef<{ $implicit: T }>>(TemplateRef);

  static ngTemplateContextGuard<T>(_: TableRow<T>, _context: unknown): _context is { $implicit: T } {
    return true;
  }
}

/**
 * Table with a search box, sorting by column header and pages. What is put inside stands left of the search box,
 * and an element with the attribute `bulk` floats above the page buttons.
 */
@Component({
  selector: "app-data-table",
  imports: [CdkScrollable, LucideArrowUpDown, LucideChevronDown, LucideChevronUp, LucideSearch, NgTemplateOutlet, Pages],
  host: { class: "block scroll-mt-20 " + FIXED_TABLE },
  template: `
    <div class="flex shrink-0 flex-wrap items-center gap-2 p-4">
      <ng-content />
      <label class="relative w-full sm:ml-auto sm:w-60">
        <svg lucideSearch class="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"></svg>
        <input
          class="input h-9 border-transparent bg-secondary pl-9"
          [placeholder]="searchPlaceholder()"
          [attr.aria-label]="searchPlaceholder()"
          (input)="search.set($any($event.target).value)"
        />
      </label>
    </div>

    <div #scroller cdkScrollable [class]="fixedRows" [class.pb-20]="picked().size" [class.scroll-pb-20]="picked().size" tabindex="0" role="region" aria-label="Rows">
      <table class="w-full text-sm">
        <thead [class]="fixedHead">
          <tr class="[&>th:first-child]:pl-4 [&>th]:px-3 [&>th]:py-2.5 [&>th]:font-medium">
            @if (rowId()) {
              <th class="w-10">
                <input type="checkbox" class="check" aria-label="Select all on this page" [checked]="pageSelected()" (change)="selectPage()" />
              </th>
            }
            @for (column of columns(); track column.label) {
              @let direction = sort()?.column === column ? sort()!.direction : 0;
              <th
                [class.text-right]="column.right"
                [class.max-md:hidden]="column.wide"
                [attr.aria-sort]="direction === 1 ? 'ascending' : direction === -1 ? 'descending' : null"
              >
                @if (column.value) {
                  <button
                    type="button"
                    class="inline-flex select-none items-center gap-1.5 whitespace-nowrap font-medium uppercase tracking-wide hover:text-foreground"
                    (click)="toggleSort(column)"
                  >
                    {{ column.label }}
                    @if (direction === 1) {
                      <svg lucideChevronUp class="size-3"></svg>
                    } @else if (direction === -1) {
                      <svg lucideChevronDown class="size-3"></svg>
                    } @else {
                      <svg lucideArrowUpDown class="size-3 opacity-40"></svg>
                    }
                  </button>
                } @else {
                  <span [class.sr-only]="!column.label">{{ column.label || "Actions" }}</span>
                }
              </th>
            }
          </tr>
        </thead>
        <tbody class="stagger">
          @for (row of visible(); track row) {
            @let id = rowId()?.(row);
            <tr
              class="pick-row border-b last:border-0 [&>td:first-child]:pl-4 [&>td]:px-3 [&>td]:py-3"
              [attr.aria-selected]="id ? picked().has(id) : null"
            >
              @if (id) {
                <td>
                  <input type="checkbox" class="check" [attr.aria-label]="'Select ' + searchBy()(row)" [checked]="picked().has(id)" (change)="pick([id], !picked().has(id))" />
                </td>
              }
              <ng-container [ngTemplateOutlet]="rows().template" [ngTemplateOutletContext]="{ $implicit: row }" />
            </tr>
          } @empty {
            <tr>
              <td [attr.colspan]="columns().length + (rowId() ? 1 : 0)" class="p-10 text-center text-muted-foreground">{{ emptyText() }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>

    <div [class]="fixedFoot">
      <div class="pointer-events-none absolute inset-x-0 bottom-full mb-3 flex justify-center px-4"><ng-content select="[bulk]" /></div>
      <span role="status">{{ found().length }} result{{ found().length === 1 ? "" : "s" }}</span>
      @if (pages() > 1) {
        <app-pages [page]="page()" [total]="pages()" (go)="page.set($event)" />
      }
    </div>
  `,
})
export class DataTable<T> {
  readonly columns = input.required<Column<T>[]>();
  /** The text of a row that the search box looks in. */
  readonly searchBy = input.required<(row: T) => string>();
  readonly searchPlaceholder = input.required<string>();
  readonly emptyText = input.required<string>();
  /** Gives the rows a checkbox. */
  readonly rowId = input<(row: T) => string>();
  readonly picked = model<ReadonlySet<string>>(new Set());

  protected readonly fixedRows = FIXED_ROWS;
  protected readonly fixedHead = FIXED_HEAD;
  protected readonly fixedFoot = FIXED_FOOT;
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>("scroller");
  protected readonly rows = contentChild.required<TableRow<T>>(TableRow);
  protected readonly search = signal("");
  protected readonly sort = signal<{ column: Column<T>; direction: 1 | -1 } | null>(null);

  protected readonly found = computed(() => {
    const text = this.search().toLowerCase();
    const searchBy = this.searchBy();
    return this.rows()
      .appRow()
      .filter((row) => searchBy(row).toLowerCase().includes(text));
  });
  private readonly sorted = computed(() => {
    const sort = this.sort();
    if (!sort) return this.found();
    const value = sort.column.value!;
    return [...this.found()].sort((a, b) => sort.direction * compare(value(a), value(b)));
  });
  protected readonly pages = computed(() => Math.ceil(this.found().length / PAGE_SIZE));
  /** A new search or order starts at the first page. Loading the rows again keeps the page. */
  protected readonly page = linkedSignal<{ search: string; sort: unknown; pages: number }, number>({
    source: () => ({ search: this.search(), sort: this.sort(), pages: this.pages() }),
    computation: (now, before) =>
      before?.source.search === now.search && before.source.sort === now.sort
        ? Math.min(before.value, Math.max(0, now.pages - 1))
        : 0,
  });
  protected readonly visible = computed(() =>
    this.sorted().slice(this.page() * PAGE_SIZE, (this.page() + 1) * PAGE_SIZE),
  );

  protected readonly pageSelected = computed(() => this.visible().every((row) => this.picked().has(this.rowId()!(row))));

  constructor() {
    effect(() => {
      this.page();
      this.search();
      this.sort();
      backToTop(this.scroller().nativeElement);
    });
  }

  protected selectPage() {
    this.pick(this.visible().map(this.rowId()!), !this.pageSelected());
  }

  protected pick(ids: string[], on: boolean) {
    const picked = new Set(this.picked());
    for (const id of ids) {
      if (on) picked.add(id);
      else picked.delete(id);
    }
    this.picked.set(picked);
  }

  /** First click sorts text from A to Z and numbers from high to low, the next one turns it round, the third stops. */
  protected toggleSort(column: Column<T>) {
    const sample = this.rows().appRow().map(column.value!).find((v) => v != null);
    const first = typeof sample === "string" ? 1 : -1;
    const sort = this.sort();
    if (sort?.column !== column) this.sort.set({ column, direction: first });
    else if (sort.direction === first) this.sort.set({ column, direction: first === 1 ? -1 : 1 });
    else this.sort.set(null);
  }
}

/** What a page with a table looks like while it loads: the cards with numbers, if it has them, and rows. */
@Component({
  selector: "app-table-skeleton",
  host: { class: "contents" },
  template: `
    <p class="sr-only" role="status">Loading…</p>
    @if (cards()) {
      <div class="mb-4 grid gap-3" [class]="cards() === 3 ? 'grid-cols-3' : 'grid-cols-2 xl:grid-cols-4'">
        @for (_ of [].constructor(cards()); track $index) {
          <div class="card space-y-2 p-4">
            <div class="skeleton h-3 w-2/3"></div>
            <div class="skeleton h-7 w-1/2"></div>
            <div class="skeleton h-3 w-3/4"></div>
          </div>
        }
      </div>
    }
    <div [class]="fixedTable">
      <div class="flex flex-wrap items-center gap-2 border-b p-4">
        @for (_ of [1, 2, 3]; track $index) {
          <div class="skeleton h-8 w-20 rounded-full"></div>
        }
        <div class="skeleton h-9 w-full rounded-lg sm:ml-auto sm:w-60"></div>
      </div>
      <div class="md:min-h-0 md:overflow-hidden">
        @for (_ of [1, 2, 3, 4, 5, 6, 7, 8]; track $index) {
          <div class="flex items-center gap-4 border-b px-4 py-3 last:border-0">
            <div class="skeleton size-9 shrink-0"></div>
            <div class="flex-1 space-y-1.5">
              <div class="skeleton h-3.5 w-1/2"></div>
              <div class="skeleton h-3 w-1/3"></div>
            </div>
            <div class="skeleton h-4 w-24 max-md:hidden"></div>
            <div class="skeleton h-5 w-16 rounded-full"></div>
          </div>
        }
      </div>
    </div>
  `,
})
export class TableSkeleton {
  readonly cards = input(0);
  protected readonly fixedTable = FIXED_TABLE;
}

function compare(a: unknown, b: unknown): number {
  if (typeof a === "string" || typeof b === "string") {
    return String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true });
  }
  return Number(a ?? 0) - Number(b ?? 0);
}
