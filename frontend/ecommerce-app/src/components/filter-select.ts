import { Component, input, model } from "@angular/core";
import { LucideChevronDown } from "@lucide/angular";

/** A filter in the shape of a chip. An empty value means "all". */
@Component({
  selector: "app-filter-select",
  imports: [LucideChevronDown],
  host: { class: "relative inline-flex items-center" },
  template: `
    <select
      class="chip h-9 max-w-40 appearance-none truncate pr-7"
      [class]="value() ? 'border-foreground/60 bg-secondary' : ''"
      [attr.aria-label]="label()"
      (change)="value.set($any($event.target).value)"
    >
      <option value="" [selected]="!value()">{{ label() }}</option>
      @for (o of options(); track o.value) {
        <option [value]="o.value" [selected]="o.value === value()">{{ o.label }}</option>
      }
    </select>
    <svg lucideChevronDown class="pointer-events-none absolute right-2.5 size-3"></svg>
  `,
})
export class FilterSelect {
  readonly label = input.required<string>();
  readonly options = input.required<{ value: string; label: string }[]>();
  readonly value = model("");
}
