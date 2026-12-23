import { Component } from "@angular/core";
import { RouterLink, RouterOutlet } from "@angular/router";
import { LucideBadgeCheck, LucideDynamicIcon, LucideStar, LucideTruck } from "@lucide/angular";
import { formatMoney } from "@/lib/utils";
import { FREE_SHIPPING } from "@/stores/cart";

/** What the shop stands for on the left, the form on the right. */
@Component({
  selector: "app-auth-layout",
  imports: [LucideDynamicIcon, RouterLink, RouterOutlet],
  template: `
    <div class="grid min-h-screen lg:grid-cols-2">
      <aside class="hidden p-4 lg:block">
        <div class="flex h-full flex-col justify-between rounded-3xl bg-[#0C0F19] p-12 text-white">
          <a routerLink="/" class="flex w-fit items-baseline text-2xl font-semibold tracking-tighter" aria-label="Étoile home"
            >Étoile<span class="ml-0.5 size-2 rounded-full bg-accent"></span
          ></a>
          <div>
            <p class="max-w-md font-display text-5xl font-semibold leading-[1.05]">Considered things from independent sellers</p>
            <ul class="stagger mt-10 space-y-5">
              @for (fact of facts; track fact.title) {
                <li class="flex items-center gap-4">
                  <span class="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
                    <svg [lucideIcon]="fact.icon" class="size-5"></svg>
                  </span>
                  <div>
                    <p class="font-medium">{{ fact.title }}</p>
                    <p class="text-sm text-white/60">{{ fact.text }}</p>
                  </div>
                </li>
              }
            </ul>
          </div>
          <p class="text-sm text-white/60">© {{ year }} Étoile</p>
        </div>
      </aside>

      <main class="flex flex-col p-6 lg:p-12">
        <a routerLink="/" class="flex w-fit items-baseline text-xl font-semibold tracking-tighter lg:hidden" aria-label="Étoile home"
          >Étoile<span class="ml-0.5 size-1.5 rounded-full bg-accent"></span
        ></a>
        <div class="m-auto w-full max-w-sm py-10"><router-outlet /></div>
      </main>
    </div>
  `,
})
export class AuthLayout {
  protected readonly year = new Date().getFullYear();
  protected readonly facts = [
    { icon: LucideBadgeCheck, title: "Checked sellers", text: "We look at every shop before it can sell." },
    { icon: LucideStar, title: "Real reviews", text: "Only customers who received a product can review it." },
    { icon: LucideTruck, title: "Free delivery", text: `For every order from ${formatMoney(FREE_SHIPPING)}.` },
  ];
}
