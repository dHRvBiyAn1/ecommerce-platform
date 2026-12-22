import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from "@angular/core";

const FROM = {
  fade: "none",
  "slide-up": "translateY(20px)",
  "slide-left": "translateX(20px)",
  "slide-right": "translateX(-20px)",
  scale: "scale(0.95)",
};

/** Animates an element in the first time it scrolls into view. */
@Directive({ selector: "[appReveal]" })
export class Reveal {
  readonly appReveal = input.required<keyof typeof FROM>();
  readonly delay = input(0);

  constructor() {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let observer: IntersectionObserver | undefined;
    afterNextRender(() => {
      el.style.opacity = "0";
      observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          observer?.disconnect();
          el.style.opacity = "";
          el.animate([{ opacity: 0, transform: FROM[this.appReveal()] }, { opacity: 1, transform: "none" }], {
            duration: 500,
            delay: this.delay() * 1000,
            easing: "cubic-bezier(0.21, 0.47, 0.32, 0.98)",
            fill: "backwards",
          });
        },
        { threshold: 0.2 },
      );
      observer.observe(el);
    });
    inject(DestroyRef).onDestroy(() => observer?.disconnect());
  }
}
