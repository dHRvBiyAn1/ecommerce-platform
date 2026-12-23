import { Component, computed, input } from "@angular/core";

/** Points of a line in a box of 72 by 28, or none when there is nothing to draw. */
export function sparkline(values: number[]): string {
  if (values.length < 2 || !values.some(Boolean)) return "";
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const step = 68 / (values.length - 1);
  return values.map((v, i) => `${(2 + i * step).toFixed(1)},${(25 - (22 * (v - low)) / span).toFixed(1)}`).join(" ");
}

/** The change from one number to the next in percent. Null when there is nothing to compare with. */
export const change = (now: number, before: number) => (before ? Math.round((100 * (now - before)) / before) : null);

/** One number of the shop with a hint under it: how it changed, or what it means. */
@Component({
  selector: "app-stat-card",
  host: { class: "card flex min-w-0 justify-between gap-2 p-4" },
  template: `
    <div class="min-w-0">
      <p class="text-xs text-muted-foreground">{{ label() }}</p>
      <p class="mt-1 truncate text-2xl font-semibold tabular-nums tracking-tight">{{ value() }}</p>
      <p class="mt-1 text-xs text-muted-foreground">
        @if (percent() !== undefined && percent() !== null) {
          <span class="font-medium" [class]="percent()! < 0 ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-300'"
            >{{ percent()! > 0 ? "+" : "" }}{{ percent() }}%</span
          >
        }
        {{ hint() }}
      </p>
    </div>
    @if (points(); as line) {
      <svg viewBox="0 0 72 28" class="hidden h-7 w-[4.5rem] shrink-0 self-end sm:block" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <polyline class="animate-draw" [attr.points]="line" pathLength="1" stroke-dasharray="1" />
      </svg>
    }
  `,
})
export class StatCard {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly hint = input("");
  readonly percent = input<number | null>();
  readonly line = input<number[]>([]);
  protected readonly points = computed(() => sparkline(this.line()));
}
