import { Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";

/** Brand panel on the left, the form on the right. */
@Component({
  selector: "app-auth-layout",
  imports: [RouterOutlet],
  template: `
    <div class="grid min-h-screen lg:grid-cols-2">
      <aside class="relative hidden overflow-hidden bg-primary text-primary-foreground lg:flex lg:flex-col">
        <div
          aria-hidden="true"
          class="absolute inset-0"
          style="background-image: radial-gradient(ellipse 80% 60% at 30% 30%, hsl(var(--accent) / 0.55), transparent 60%), radial-gradient(ellipse 90% 70% at 70% 80%, hsl(220 80% 30% / 0.6), transparent 60%)"
        ></div>
        <div class="relative z-10 flex h-full flex-col justify-between p-12">
          <header class="flex items-center gap-3">
            <div
              class="grid h-10 w-10 place-items-center rounded-md bg-accent font-display text-lg font-bold text-accent-foreground"
            >
              É
            </div>
            <span class="font-display text-xl font-semibold tracking-tight">Étoile</span>
          </header>

          <div class="space-y-6">
            <h1 class="font-display text-5xl font-semibold leading-[1.05] tracking-tight">
              Sell.
              <br />
              Discover.
              <br />
              <span class="text-accent">Belong.</span>
            </h1>
            <p class="max-w-md text-balance text-lg text-primary-foreground/70">
              A modern marketplace for considered things.
            </p>
          </div>

          <footer
            class="flex items-end justify-between text-xs uppercase tracking-[0.18em] text-primary-foreground/50"
          >
            <span>vol. 01 — issue 01</span>
            <span>2026</span>
          </footer>
        </div>
      </aside>

      <main class="flex items-center justify-center bg-background p-6 lg:p-12">
        <div class="w-full max-w-md">
          <router-outlet />
        </div>
      </main>
    </div>
  `,
})
export class AuthLayout {}
