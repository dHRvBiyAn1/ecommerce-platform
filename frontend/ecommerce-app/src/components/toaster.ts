import { Component, ElementRef, effect, inject, signal } from "@angular/core";
import { LucideX } from "@lucide/angular";

interface ToastOptions {
  description?: string;
  action?: { label: string; onClick: () => void };
}

interface Toast extends ToastOptions {
  id: number;
  type: "success" | "error";
  title: string;
}

const toasts = signal<Toast[]>([]);
const paused = signal(false);
let nextId = 0;

const dismiss = (id: number) => toasts.update((all) => all.filter((t) => t.id !== id));

function show(type: Toast["type"], title: string, options: ToastOptions = {}) {
  const id = nextId++;
  toasts.update((all) => [{ id, type, title, ...options }, ...all].slice(0, 3));
  // Stays while the pointer is on it, so there is time to read it.
  const expire = () => (paused() ? void setTimeout(expire, 1000) : dismiss(id));
  setTimeout(expire, 4000);
}

export const toast = {
  success: (title: string, options?: ToastOptions) => show("success", title, options),
  error: (title: string, options?: ToastOptions) => show("error", title, options),
};

@Component({
  selector: "app-toaster",
  imports: [LucideX],
  host: {
    popover: "manual",
    role: "region",
    "aria-label": "Notifications",
    "aria-live": "polite",
    class:
      "inset-auto right-4 top-4 m-0 w-[calc(100%-2rem)] flex-col gap-3.5 overflow-visible bg-transparent transition-[display,overlay] duration-300 [transition-behavior:allow-discrete] sm:right-8 sm:top-8 sm:w-[356px] [&:popover-open]:flex",
    "(mouseenter)": "paused.set(true)",
    "(mouseleave)": "paused.set(false)",
  },
  template: `
    @for (t of toasts(); track t.id) {
      <div
        class="relative flex items-center gap-1.5 rounded-lg border p-4 text-[13px] shadow-lg duration-300 animate-in fade-in-0 slide-in-from-top-4"
        animate.leave="pointer-events-none motion-safe:!duration-200 animate-out fade-out-0 slide-out-to-top-4 fill-mode-forwards"
        [class]="
          t.type === 'success'
            ? 'border-[hsl(145,92%,91%)] bg-[hsl(143,85%,96%)] text-[hsl(140,100%,27%)]'
            : 'border-[hsl(359,100%,94%)] bg-[hsl(359,100%,97%)] text-[hsl(360,100%,45%)]'
        "
      >
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" class="mr-1 h-5 w-5 shrink-0">
          @if (t.type === "success") {
            <path
              fill-rule="evenodd"
              clip-rule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
            />
          } @else {
            <path
              fill-rule="evenodd"
              clip-rule="evenodd"
              d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z"
            />
          }
        </svg>
        <div class="flex-1">
          <div class="font-medium leading-normal">{{ t.title }}</div>
          @if (t.description) {
            <div class="leading-snug">{{ t.description }}</div>
          }
        </div>
        @if (t.action; as action) {
          <button
            type="button"
            class="h-6 rounded bg-primary px-2 text-xs font-medium text-primary-foreground"
            (click)="action.onClick(); dismiss(t.id)"
          >
            {{ action.label }}
          </button>
        }
        <button
          type="button"
          aria-label="Close toast"
          class="absolute -left-2 -top-2 grid h-5 w-5 place-items-center rounded-full border border-inherit bg-inherit"
          (click)="dismiss(t.id)"
        >
          <svg lucideX class="h-3 w-3"></svg>
        </button>
      </div>
    }
  `,
})
export class Toaster {
  protected readonly toasts = toasts;
  protected readonly paused = paused;
  protected readonly dismiss = dismiss;

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // Opening it again puts it above a dialog that was opened in the meantime.
    effect(() => {
      const any = toasts().length > 0;
      el.hidePopover?.();
      if (any) el.showPopover?.();
      else paused.set(false);
    });
  }
}
