import { Component } from "@angular/core";
import { RouterLink } from "@angular/router";
import { LucideArrowRight, LucideArrowUpRight, LucideSparkles } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { listCategories, listProducts } from "@/api/products";
import { DecryptedText, DotField, TypedText } from "@/components/bits";
import { ProductArt } from "@/components/product-art";
import { Reveal } from "@/components/reveal";
import { formatMoney } from "@/lib/utils";

@Component({
  selector: "app-home",
  imports: [
    DecryptedText,
    DotField,
    LucideArrowRight,
    LucideArrowUpRight,
    LucideSparkles,
    ProductArt,
    Reveal,
    RouterLink,
    TypedText,
  ],
  template: `
    <div class="space-y-24 pb-24">
      <section class="relative overflow-hidden pt-12">
        <app-dot-field />
        <div class="container relative">
          <div appReveal="slide-up" class="grid items-center gap-10 lg:grid-cols-12">
            <div class="lg:col-span-7">
              <span
                class="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1 text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground"
              >
                <svg lucideSparkles class="h-3.5 w-3.5 text-accent"></svg>
                <app-decrypted-text text="Vol. 01 · The arrival edition" />
              </span>
              <h1 class="mt-6 font-display text-5xl font-semibold leading-[1.02] tracking-tight md:text-7xl">
                Goods that <em class="font-display not-italic text-accent">linger</em>.<br />
                Stories that
                <span class="underline decoration-accent decoration-2 underline-offset-8">stay</span>.
              </h1>
              <p class="mt-6 max-w-xl text-balance text-lg text-muted-foreground">
                An editorial marketplace for makers, sellers, and buyers who care about the difference between a
                product and a thing worth keeping.
              </p>
              <div class="mt-8 flex flex-wrap items-center gap-3">
                <div class="glow">
                  <a routerLink="/products" class="btn btn-accent btn-lg">
                    Shop the collection <svg lucideArrowRight></svg>
                  </a>
                </div>
                <a routerLink="/register" class="btn btn-outline btn-lg backdrop-blur-sm">
                  Become a seller <svg lucideArrowUpRight></svg>
                </a>
              </div>
            </div>

            <div class="lg:col-span-5">
              <div class="grid grid-cols-2 gap-3">
                <div class="space-y-3">
                  <app-product-art seed="A1" label="No. 01" class="ring-border" />
                  <app-product-art seed="A22-tall" ratio="portrait" label="No. 02" class="ring-border" />
                </div>
                <div class="mt-12 space-y-3">
                  <app-product-art seed="B7" ratio="portrait" label="No. 03" class="ring-border" />
                  <app-product-art seed="C4" label="No. 04" class="ring-border" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="container">
        <div appReveal="fade" class="mb-8 flex items-end justify-between gap-4">
          <div>
            <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">Browse</p>
            <h2 class="mt-2 font-display text-3xl font-semibold tracking-tight md:text-4xl">By interest</h2>
          </div>
          <a
            routerLink="/products"
            class="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-accent"
          >
            All products <svg lucideArrowRight class="h-4 w-4"></svg>
          </a>
        </div>

        <div class="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
          @if (categories.isLoading()) {
            @for (i of [1, 2, 3, 4, 5, 6]; track i) {
              <div class="space-y-3 rounded-xl border p-4">
                <div class="skeleton aspect-square w-full"></div>
                <div class="flex justify-between">
                  <div class="skeleton h-4 w-2/3"></div>
                  <div class="skeleton h-4 w-4"></div>
                </div>
              </div>
            }
          } @else {
            @for (c of categories.data()?.slice(0, 12); track c.id; let i = $index) {
              <div appReveal="scale" [delay]="i * 0.05">
                <div class="border-glow h-full">
                  <a
                    [routerLink]="['/categories', c.id]"
                    class="group block overflow-hidden p-4 transition-all active:scale-[0.98]"
                  >
                    <app-product-art [seed]="c.id" [label]="number(i)" />
                    <div class="mt-3 flex items-center justify-between">
                      <span class="font-display text-sm font-semibold tracking-tight">{{ c.name }}</span>
                      <svg
                        lucideArrowUpRight
                        class="h-4 w-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-accent"
                      ></svg>
                    </div>
                  </a>
                </div>
              </div>
            } @empty {
              <div class="card col-span-full border-dashed p-6 text-sm text-muted-foreground">
                <app-typed-text
                  text="No categories yet. Once an admin creates them they will appear here."
                  [cursor]="false"
                />
              </div>
            }
          }
        </div>
      </section>

      <section class="container">
        <div appReveal="fade" class="mb-8 flex items-end justify-between gap-4">
          <div>
            <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">In rotation</p>
            <h2 class="mt-2 font-display text-3xl font-semibold tracking-tight md:text-4xl">Newly listed</h2>
          </div>
          <a
            routerLink="/products"
            [queryParams]="{ sort: 'createdAt,desc' }"
            class="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition-colors hover:text-accent"
          >
            See all <svg lucideArrowRight class="h-4 w-4"></svg>
          </a>
        </div>

        <div class="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          @if (products.isLoading()) {
            @for (i of [1, 2, 3, 4, 5, 6, 7, 8]; track i) {
              <div class="space-y-4">
                <div class="skeleton aspect-[3/4] w-full rounded-xl"></div>
                <div class="space-y-2">
                  <div class="skeleton h-3 w-1/4"></div>
                  <div class="flex justify-between gap-4">
                    <div class="skeleton h-5 w-2/3"></div>
                    <div class="skeleton h-5 w-1/4"></div>
                  </div>
                </div>
              </div>
            }
          } @else {
            @for (p of products.data()?.content; track p.id; let i = $index) {
              <div appReveal="slide-up" [delay]="i * 0.05">
                <div class="border-glow rounded-2xl">
                  <a [routerLink]="['/products', p.id]" class="group block p-2">
                    <div class="relative overflow-hidden rounded-xl">
                      <app-product-art
                        [seed]="p.sku || p.id"
                        ratio="portrait"
                        [label]="'No. ' + number(i)"
                        class="transition-transform duration-700 ease-out group-hover:scale-110"
                      />
                      <div
                        class="absolute inset-0 bg-black/0 transition-colors duration-500 group-hover:bg-black/10"
                      ></div>
                    </div>
                    <div class="mt-4 flex items-start justify-between gap-3 px-1">
                      <div class="min-w-0">
                        <p class="font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">{{ p.sku }}</p>
                        <h3 class="mt-1 truncate font-display text-base font-semibold tracking-tight">
                          {{ p.name }}
                        </h3>
                      </div>
                      <span class="shrink-0 font-mono text-sm">{{ formatMoney(p.price) }}</span>
                    </div>
                  </a>
                </div>
              </div>
            } @empty {
              <div class="card col-span-full border-dashed p-10 text-center">
                <p class="text-sm text-muted-foreground">
                  <app-typed-text text="No products yet. Sellers, the front page is yours to claim." />
                </p>
                <div class="glow mt-4">
                  <a routerLink="/admin/products/new" class="btn btn-accent btn-sm">List your first product</a>
                </div>
              </div>
            }
          }
        </div>
      </section>

      <section class="container">
        <div
          appReveal="fade"
          class="relative grid items-center gap-10 overflow-hidden rounded-3xl border bg-card p-10 text-card-foreground md:grid-cols-2 md:p-16"
        >
          <div aria-hidden="true" class="absolute inset-0 overflow-hidden opacity-10 dark:opacity-20">
            <div
              class="absolute inset-[-100%] animate-slow-spin bg-[conic-gradient(from_0deg,#DB2777,#F472B6,#CA8A04,#2563EB)] opacity-30 blur-[100px]"
            ></div>
          </div>
          <div class="relative z-10">
            <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">For sellers</p>
            <h2 class="mt-3 font-display text-4xl font-semibold leading-tight tracking-tight md:text-5xl">
              Sell to people who notice.
            </h2>
            <p class="mt-4 max-w-md text-balance text-lg text-muted-foreground">
              Listings go live in minutes. Stripe, GST and shipping on us. We don't take a cut for being clever.
            </p>
            <div class="glow mt-8">
              <a routerLink="/register" class="btn btn-accent btn-lg shadow-xl shadow-accent/10">
                Open a seller account <svg lucideArrowRight></svg>
              </a>
            </div>
          </div>
          <div class="relative">
            <div
              class="aspect-[5/4] w-full rounded-2xl shadow-2xl ring-1 ring-white/10"
              style="background-image: linear-gradient(135deg, hsl(var(--accent) / 0.85), hsl(220 80% 30%))"
            ></div>
          </div>
        </div>
      </section>
    </div>
  `,
})
export class HomePage {
  protected readonly formatMoney = formatMoney;
  protected readonly number = (index: number) => String(index + 1).padStart(2, "0");

  protected readonly products = injectQuery(() => ({
    queryKey: ["products", "featured"],
    queryFn: () => listProducts({ size: 8, sort: "createdAt,desc" }),
  }));
  protected readonly categories = injectQuery(() => ({
    queryKey: ["categories"],
    queryFn: listCategories,
  }));
}
