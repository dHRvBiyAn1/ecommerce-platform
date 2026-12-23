import { Component, computed, input, linkedSignal } from "@angular/core";
import type { DailyRevenue } from "@/api/types";
import { formatDay, formatMoney } from "@/lib/utils";

const MOST_BARS = 31;

/** Revenue over time as bars. Long periods are put together so that the bars stay wide enough. */
@Component({
  selector: "app-revenue-chart",
  host: { class: "block" },
  template: `
    @let shown = bars()[active()] ?? null;
    <p class="flex h-5 items-baseline gap-2 text-xs text-muted-foreground" role="status">
      @if (shown) {
        <b class="text-sm font-semibold tabular-nums text-foreground">{{ formatMoney(shown.revenue) }}</b>
        {{ shown.orders }} {{ shown.orders === 1 ? "order" : "orders" }} · {{ shown.label }}
      } @else {
        Point at a bar to see its day.
      }
    </p>
    <div class="relative mt-3 h-48">
      @for (line of lines(); track $index) {
        <span class="absolute inset-x-0 border-t border-dashed" [style.bottom.%]="line.at">
          <span class="absolute -top-4 left-0 bg-card pr-1 text-[10px] tabular-nums text-muted-foreground">{{ line.text }}</span>
        </span>
      }
      <div class="absolute inset-0 flex items-end gap-0.5 pl-12" (mouseleave)="active.set(-1)">
        @for (bar of bars(); track bar.label) {
          <button
            type="button"
            class="group flex h-full min-w-0 flex-1 items-end focus-visible:outline-none"
            [attr.aria-label]="bar.label + ': ' + formatMoney(bar.revenue) + ', ' + bar.orders + ' orders'"
            (mouseenter)="active.set($index)"
            (focus)="active.set($index)"
          >
            <span
              class="block w-full origin-bottom animate-grow rounded-t transition-colors"
              [class]="active() === $index ? 'bg-accent ring-1 ring-foreground/60' : bar.revenue ? 'bg-primary' : 'bg-border'"
              [style.height.%]="bar.height"
              [style.min-height.px]="2"
            ></span>
          </button>
        }
      </div>
    </div>
    <div class="mt-2 flex justify-between pl-12 text-[10px] text-muted-foreground" aria-hidden="true">
      <span>{{ formatDay(days()[0]?.day) }}</span><span>{{ formatDay(days().at(-1)?.day) }}</span>
    </div>
  `,
})
export class RevenueChart {
  readonly days = input.required<DailyRevenue[]>();
  protected readonly formatMoney = formatMoney;
  protected readonly formatDay = formatDay;
  protected readonly active = linkedSignal({ source: this.days, computation: () => -1 });

  private readonly groups = computed(() => {
    const size = Math.ceil(this.days().length / MOST_BARS);
    return Array.from({ length: Math.ceil(this.days().length / size) }, (_, i) => this.days().slice(i * size, (i + 1) * size));
  });
  private readonly top = computed(() => niceTop(Math.max(...this.groups().map((g) => sum(g, "revenue")), 1)));
  protected readonly bars = computed(() =>
    this.groups().map((group) => {
      const first = formatDay(group[0].day);
      const revenue = sum(group, "revenue");
      return {
        label: group.length > 1 ? `${first} – ${formatDay(group.at(-1)!.day)}` : first,
        revenue,
        orders: sum(group, "orders"),
        height: (100 * revenue) / this.top(),
      };
    }),
  );
  protected readonly lines = computed(() =>
    [1, 0.5].map((part) => ({
      at: part * 100,
      text: "₹" + new Intl.NumberFormat("en-IN", { notation: "compact" }).format(this.top() * part),
    })),
  );
}

export const sum = (days: DailyRevenue[], field: "revenue" | "orders") => days.reduce((total, day) => total + day[field], 0);

/** The next round number: 1, 2 or 5 with zeros. */
function niceTop(value: number) {
  const power = 10 ** Math.floor(Math.log10(value));
  return power * [1, 2, 5, 10].find((step) => step * power >= value)!;
}
