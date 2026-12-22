import { Component, computed, input } from "@angular/core";
import { gradientFromSeed } from "@/lib/utils";

const NOISE = `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.06 0"/></filter><rect width="100%" height="100%" filter="url(%23n)"/></svg>')`;

/** The product photo, or a gradient that is always the same for the same seed (SKU or id). */
@Component({
  selector: "app-product-art",
  host: {
    class: "product-art group/art",
    "[class.aspect-square]": "ratio() === 'square'",
    "[class.aspect-[3/4]]": "ratio() === 'portrait'",
    "[style]": "background()",
    "(mousemove)": "moveLight($event)",
  },
  template: `
    <div
      class="pointer-events-none absolute -inset-px bg-[radial-gradient(200px_circle_at_var(--x)_var(--y),rgba(255,255,255,0.15),transparent_80%)] opacity-0 transition duration-300 group-hover/art:opacity-100"
    ></div>
    @if (!imageUrl()) {
      <div
        aria-hidden="true"
        class="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-white/15 blur-2xl"
      ></div>
    }
    <div
      aria-hidden="true"
      class="pointer-events-none absolute bottom-6 left-6 right-6 flex items-end justify-between text-[10px] uppercase tracking-[0.18em] text-white/80 mix-blend-overlay"
    >
      <span class="font-mono">SKU · {{ seed().slice(-6).toUpperCase() }}</span>
      @if (label()) {
        <span class="font-display font-medium">{{ label() }}</span>
      }
    </div>
  `,
})
export class ProductArt {
  readonly seed = input.required<string>();
  readonly ratio = input<"square" | "portrait">("square");
  readonly label = input<string>();
  readonly imageUrl = input<string | null>();

  protected readonly background = computed(() => {
    const url = this.imageUrl();
    if (url) {
      return {
        "background-image": `url(${JSON.stringify(url)})`,
        "background-size": "cover",
        "background-position": "center",
      };
    }
    const { from, to, angle } = gradientFromSeed(this.seed());
    return {
      "background-image": `linear-gradient(${angle}deg, ${from}, ${to}), ${NOISE}`,
      "background-blend-mode": "soft-light",
    };
  });

  protected moveLight(e: MouseEvent) {
    const el = e.currentTarget as HTMLElement;
    const box = el.getBoundingClientRect();
    el.style.setProperty("--x", `${e.clientX - box.left}px`);
    el.style.setProperty("--y", `${e.clientY - box.top}px`);
  }
}
