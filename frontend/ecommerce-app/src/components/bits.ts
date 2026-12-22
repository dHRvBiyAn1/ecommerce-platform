import { Component, DestroyRef, ElementRef, type OnInit, inject, input, signal } from "@angular/core";

/** Dots behind the hero that light up around the pointer. */
@Component({
  selector: "app-dot-field",
  host: {
    class: "absolute inset-0 -z-10 overflow-hidden",
    "aria-hidden": "true",
    "(window:mousemove)": "moveLight($event)",
  },
  template: `
    <div class="dots absolute inset-0 opacity-15"></div>
    <div class="dots light absolute inset-0 opacity-60"></div>
  `,
  styles: `
    .dots {
      background-image: radial-gradient(hsl(var(--accent)) 1.5px, transparent 1.5px);
      background-size: 16px 16px;
    }
    .light {
      mask-image: radial-gradient(140px circle at var(--x) var(--y), black 0%, transparent 100%);
    }
  `,
})
export class DotField {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected moveLight(e: MouseEvent) {
    const box = this.el.getBoundingClientRect();
    this.el.style.setProperty("--x", `${e.clientX - box.left}px`);
    this.el.style.setProperty("--y", `${e.clientY - box.top}px`);
  }
}

const CHARS = "ABCDEFGHJKLMNOPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz0123456789@#$%^&*()";

/** Text that starts as random letters and settles from left to right. */
@Component({
  selector: "app-decrypted-text",
  host: { class: "inline-block font-mono" },
  template: `{{ shown() }}`,
})
export class DecryptedText implements OnInit {
  readonly text = input.required<string>();
  protected readonly shown = signal("");
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit() {
    const text = this.text();
    let settled = 0;
    const timer = setInterval(() => {
      this.shown.set(
        [...text]
          .map((char, i) => (i < settled || char === " " ? char : CHARS[Math.floor(Math.random() * CHARS.length)]))
          .join(""),
      );
      if (settled >= text.length) clearInterval(timer);
      settled += 1 / 3;
    }, 80);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }
}

/** Text that types itself. */
@Component({
  selector: "app-typed-text",
  host: { class: "inline-block" },
  template: `
    {{ text().slice(0, length()) }}
    @if (cursor() && length() < text().length) {
      <span class="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-current align-middle"></span>
    }
  `,
})
export class TypedText {
  readonly text = input.required<string>();
  readonly cursor = input(true);
  protected readonly length = signal(0);

  constructor() {
    const timer = setInterval(() => {
      this.length.update((n) => n + 1);
      if (this.length() >= this.text().length) clearInterval(timer);
    }, 30);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
