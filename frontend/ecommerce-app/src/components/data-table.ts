import { NgTemplateOutlet } from "@angular/common";
import {
  Component,
  Directive,
  TemplateRef,
  computed,
  contentChild,
  inject,
  input,
  linkedSignal,
  model,
  signal,
} from "@angular/core";
import { LucideArrowUpDown, LucideChevronDown, LucideChevronUp, LucideSearch } from "@lucide/angular";
import { Pages } from "@/components/pages";

const PAGE_SIZE = 20;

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

/** Table with a search box, sorting by column header and pages. What is put inside stands left of the search box. */
@Component({
  selector: "app-data-table",
  imports: [LucideArrowUpDown, LucideChevronDown, LucideChevronUp, LucideSearch, NgTemplateOutlet, Pages],
  host: { class: "card block overflow-hidden" },
  template: `
    <div class="flex flex-wrap items-center gap-2 p-4">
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

    <div class="overflow-x-auto">
      <table class="w-full text-sm">
        <thead class="border-y bg-secondary/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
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

    <div class="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-xs text-muted-foreground">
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

function compare(a: unknown, b: unknown): number {
  if (typeof a === "string" || typeof b === "string") {
    return String(a ?? "").localeCompare(String(b ?? ""), undefined, { numeric: true });
  }
  return Number(a ?? 0) - Number(b ?? 0);
}
