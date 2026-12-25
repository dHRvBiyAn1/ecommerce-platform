import { Component, computed, effect, inject, input, signal } from "@angular/core";
import { FormField, readonly } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import { LucideCopy, LucideEye, LucideImagePlus, LucidePlus, LucideStar, LucideX } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import type { z } from "zod";
import { addStock, getInventory } from "@/api/inventory";
import {
  createProduct,
  getProduct,
  getProductFacets,
  listCategories,
  setProductActive,
  updateProduct,
  uploadImage,
} from "@/api/products";
import { getProductExtras } from "@/api/reviews";
import type { Product } from "@/api/types";
import { AdminHeader } from "@/components/admin-header";
import { Dialog } from "@/components/dialog";
import { Field } from "@/components/field";
import { ProductArt } from "@/components/product-art";
import { Spinner } from "@/components/spinner";
import { TagInput } from "@/components/tag-input";
import { toast } from "@/components/toaster";
import { injectChange } from "@/lib/change";
import { shrinkPhoto } from "@/lib/photo";
import { ProductFormSchema } from "@/lib/product-schema";
import { errorMessage, formatMoney } from "@/lib/utils";
import { zodForm } from "@/lib/zod-form";
import { statusOf } from "@/pages/admin/products";
import { auth } from "@/stores/auth";

type Values = z.infer<typeof ProductFormSchema>;

const EMPTY: Values = {
  sku: "",
  name: "",
  description: "",
  categoryId: "",
  price: 0,
  stockQuantity: 0,
  compareAtPrice: null,
  costPrice: null,
  images: [],
  brand: "",
  material: "",
  tags: [],
  colours: [],
  features: [],
  family: "",
  edition: "",
  shipsFast: false,
  weight: null,
  hsCode: "",
};

@Component({
  selector: "app-admin-product-form",
  imports: [
    AdminHeader,
    Dialog,
    Field,
    FormField,
    LucideCopy,
    LucideEye,
    LucideImagePlus,
    LucidePlus,
    LucideStar,
    LucideX,
    ProductArt,
    RouterLink,
    Spinner,
    TagInput,
  ],
  template: `
    @let saved = id() ? existing.data() : undefined;
    @let title = id() ? (saved?.name ?? "Product") : "New product";
    <app-admin-header [title]="title" [parent]="{ label: 'Products', link: '/admin/products' }">
      @if (saved; as p) {
        <span badge class="badge" [class]="status(p).look">{{ status(p).text }}</span>
      }
      @if (saved; as p) {
        <a [routerLink]="['/products', p.id]" class="btn btn-outline btn-sm" aria-label="Preview"
          ><svg lucideEye></svg> <span class="hidden sm:inline">Preview</span></a
        >
        <a
          routerLink="/admin/products/new"
          [queryParams]="{ copy: p.id }"
          class="btn btn-outline btn-sm"
          aria-label="Duplicate"
          ><svg lucideCopy></svg> <span class="hidden sm:inline">Duplicate</span></a
        >
      }
      <a routerLink="/admin/products" class="btn btn-ghost btn-sm hidden lg:inline-flex">Discard</a>
      <button type="submit" form="product" class="btn btn-primary btn-sm hidden lg:inline-flex" [disabled]="save.isPending()">
        Save
      </button>
    </app-admin-header>

    @if (existing.isLoading()) {
      <p class="sr-only" role="status">Loading…</p>
      <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        @for (cards of [["h-96", "h-52"], ["h-20", "h-96"]]; track $index) {
          <div class="grid gap-4">
            @for (height of cards; track $index) {
              <div class="card space-y-4 p-5" [class]="height">
                <div class="skeleton h-4 w-1/4"></div>
                <div class="skeleton h-[calc(100%-2rem)]"></div>
              </div>
            }
          </div>
        }
      </div>
    } @else if (existing.error(); as error) {
      <p class="card p-10 text-center text-sm" role="alert">Could not open this product: {{ error.message }}</p>
    } @else {
      @let product = form.model();
      @let f = form.fields;
      <form
        id="product"
        class="stagger grid items-start gap-4 pb-16 lg:grid-cols-[minmax(0,1fr)_20rem] lg:pb-0"
        (submit)="form.submit($event, save.mutate)"
      >
        <div class="grid min-w-0 gap-4">
          @if (saved?.rejectionReason; as reason) {
            <p class="rounded-2xl bg-red-500/10 px-5 py-4 text-sm text-red-700 dark:text-red-300">
              <b class="font-medium">Rejected:</b> {{ reason }} Change it and save, then it is checked again.
            </p>
          }
          <section class="card space-y-4 p-5" aria-label="Product">
            <app-field label="Title" [error]="form.error(f.name)">
              <input class="input" placeholder="Linen tote, oat" [formField]="f.name" />
            </app-field>
            <app-field label="Description" [error]="form.error(f.description)">
              <textarea
                class="textarea"
                rows="5"
                placeholder="What makes this object worth keeping?"
                [formField]="f.description"
              ></textarea>
            </app-field>

            <div>
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-medium tracking-normal">Media</h2>
                <button type="button" class="text-xs font-medium underline underline-offset-4" (click)="urlOpen.set(true)">
                  Add from URL
                </button>
              </div>
              <ul class="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                @for (image of product.images; track image) {
                  <li class="group relative" [class]="$first ? 'col-span-2 row-span-2' : ''">
                    <app-product-art seed="" [imageUrl]="image" class="size-full bg-secondary" />
                    @if ($first) {
                      <span class="badge badge-primary absolute left-2 top-2">Cover</span>
                    } @else {
                      <button
                        type="button"
                        class="absolute bottom-1.5 left-1.5 grid size-7 place-items-center rounded-full bg-background/90 shadow transition-opacity focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                        [attr.aria-label]="'Make photo ' + ($index + 1) + ' the cover'"
                        title="Make cover"
                        (click)="makeCover(image)"
                      >
                        <svg lucideStar class="size-3.5"></svg>
                      </button>
                    }
                    <button
                      type="button"
                      class="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-background/90 shadow transition-opacity focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                      [attr.aria-label]="'Remove photo ' + ($index + 1)"
                      (click)="removeImage(image)"
                    >
                      <svg lucideX class="size-3.5"></svg>
                    </button>
                  </li>
                }
                <li [class]="product.images.length ? '' : 'col-span-full'">
                  <label
                    class="grid cursor-pointer place-items-center gap-1 rounded-xl border border-dashed text-xs text-muted-foreground transition-colors focus-within:ring-2 focus-within:ring-ring hover:border-foreground/40 hover:text-foreground"
                    [class]="product.images.length ? 'aspect-square' : 'h-36'"
                  >
                    <span class="grid place-items-center gap-1 text-center">
                      @if (uploading()) {
                        <app-spinner />
                      } @else {
                        <svg lucideImagePlus class="size-5"></svg>
                        {{ product.images.length ? "Add" : "Add photos. Without one the shop shows an icon." }}
                      }
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      class="sr-only"
                      aria-label="Add photos"
                      [disabled]="uploading()"
                      (change)="upload($any($event.target))"
                    />
                  </label>
                </li>
              </ul>
            </div>
          </section>

          <section class="card p-5" aria-label="Pricing">
            <h2 class="font-semibold">Pricing</h2>
            <div class="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <app-field label="Price (₹)" [error]="form.error(f.price)">
                <input class="input" type="number" step="0.01" [formField]="f.price" />
              </app-field>
              <app-field label="Compare-at price (₹)" [error]="form.error(f.compareAtPrice)">
                <input class="input" type="number" step="0.01" [formField]="f.compareAtPrice" />
                <p class="text-xs text-muted-foreground">Shown crossed out in the shop</p>
              </app-field>
              <app-field label="Cost per item (₹)" [error]="form.error(f.costPrice)">
                <input class="input" type="number" step="0.01" [formField]="f.costPrice" />
                <p class="text-xs text-muted-foreground">Customers never see it</p>
              </app-field>
            </div>
            <dl class="mt-4 grid grid-cols-2 divide-x rounded-xl bg-secondary px-1 py-3 text-sm [&>div]:px-4">
              <div>
                <dt class="text-xs text-muted-foreground">Margin</dt>
                <dd class="font-semibold tabular-nums">{{ margin() }}</dd>
              </div>
              <div>
                <dt class="text-xs text-muted-foreground">Profit per item</dt>
                <dd class="font-semibold tabular-nums">
                  {{ product.costPrice ? formatMoney(product.price - product.costPrice) : "—" }}
                </dd>
              </div>
            </dl>
          </section>

          <section class="card overflow-hidden" aria-label="Variants">
            <div class="p-5">
              <div class="flex items-start justify-between gap-3">
                <div>
                  <h2 class="font-semibold">Variants</h2>
                  <p class="text-xs text-muted-foreground">
                    Products with the same family name are shown as one, with a choice of colour and edition.
                  </p>
                </div>
                @if (saved?.attributes?.family) {
                  <a
                    routerLink="/admin/products/new"
                    [queryParams]="{ copy: saved?.id }"
                    class="btn btn-outline btn-sm"
                    ><svg lucidePlus></svg> Add variant</a
                  >
                }
              </div>
              <div class="mt-4 grid gap-4 sm:grid-cols-3">
                <app-field label="Family name">
                  <input class="input" placeholder="Linen tote" [formField]="f.family" />
                </app-field>
                <app-field label="Colour">
                  <app-tag-input [words]="product.colours" (wordsChange)="set({ colours: $event })" [suggestions]="known('colours')" />
                </app-field>
                <app-field label="Edition">
                  <input class="input" placeholder="Large" [formField]="f.edition" />
                </app-field>
              </div>
            </div>
            @if (variants().length) {
              <div class="overflow-x-auto">
                <table class="w-full text-sm">
                  <thead class="border-y bg-secondary/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <tr class="[&>th]:px-3 [&>th]:py-2.5 [&>th]:font-medium [&>th:first-child]:pl-5">
                      <th>Variant</th>
                      <th class="max-md:hidden">SKU</th>
                      <th class="text-right">Price</th>
                      <th class="!pr-5 text-right">In stock</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (v of variants(); track v.id) {
                      <tr class="border-b last:border-0 [&>td]:px-3 [&>td]:py-2.5 [&>td:first-child]:pl-5" [class.bg-accent/15]="v.id === id()">
                        <td>
                          <a [routerLink]="['/admin/products', v.id]" class="flex items-center gap-3 font-medium hover:underline">
                            <app-product-art [seed]="v.sku" [category]="v.categoryId" [imageUrl]="v.imageUrls?.[0]" class="size-8 shrink-0 !rounded-md" />
                            {{ variantName(v) }}
                          </a>
                        </td>
                        <td class="text-muted-foreground max-md:hidden">{{ v.sku }}</td>
                        <td class="text-right tabular-nums">{{ formatMoney(v.price) }}</td>
                        <td class="!pr-5 text-right font-medium tabular-nums" [class.text-destructive]="v.stockQuantity <= 0">
                          {{ v.stockQuantity }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
          </section>

          <section class="card p-5" aria-label="Shipping">
            <h2 class="font-semibold">Shipping</h2>
            <div class="mt-4 grid grid-cols-2 gap-4">
              <app-field label="Weight (g)" [error]="form.error(f.weight)">
                <input class="input" type="number" [formField]="f.weight" />
              </app-field>
              <app-field label="HS code (customs)" [error]="form.error(f.hsCode)">
                <input class="input" placeholder="8518.30" [formField]="f.hsCode" />
              </app-field>
            </div>
            <label class="mt-4 flex w-fit cursor-pointer items-center gap-2.5 text-sm">
              <input type="checkbox" class="check" [formField]="f.shipsFast" /> Ships within two days
            </label>
          </section>
        </div>

        <div class="grid min-w-0 gap-4">
          <section class="card p-5" aria-label="Status">
            <div class="flex items-center justify-between">
              <h2 class="font-semibold">Status</h2>
              @if (saved; as p) {
                <input
                  type="checkbox"
                  class="switch"
                  role="switch"
                  aria-label="Active"
                  [checked]="p.active"
                  [disabled]="activate.isPending()"
                  (change)="activate.mutate(!p.active)"
                />
              }
            </div>
            <p class="mt-1 text-xs text-muted-foreground">{{ statusText() }}</p>
          </section>

          <section class="card space-y-4 p-5" aria-label="Organization">
            <h2 class="font-semibold">Organization</h2>
            <app-field label="Category" [error]="form.error(f.categoryId)">
              <select class="select" [formField]="f.categoryId">
                <option value="" disabled>Choose…</option>
                @for (c of categories.data(); track c.id) {
                  <option [value]="c.id">{{ c.name }}</option>
                }
              </select>
            </app-field>
            <app-field label="Brand">
              <input class="input" list="brands" [formField]="f.brand" />
              <datalist id="brands">
                @for (b of known("brands"); track b) {
                  <option [value]="b"></option>
                }
              </datalist>
            </app-field>
            <app-field label="Material">
              <input class="input" list="materials" [formField]="f.material" />
              <datalist id="materials">
                @for (m of known("materials"); track m) {
                  <option [value]="m"></option>
                }
              </datalist>
            </app-field>
            <app-field label="Features">
              <app-tag-input [words]="product.features" (wordsChange)="set({ features: $event })" [suggestions]="known('features')" />
            </app-field>
            <app-field label="Tags">
              <app-tag-input [words]="product.tags" (wordsChange)="set({ tags: $event })" />
            </app-field>
          </section>

          <section class="card space-y-4 p-5" aria-label="Inventory">
            <h2 class="font-semibold">Inventory</h2>
            <app-field label="SKU" [error]="form.error(f.sku)">
              <input class="input read-only:bg-secondary" placeholder="ABC-001" [formField]="f.sku" />
            </app-field>
            @if (saved; as p) {
              @let stock = inventory.data();
              <p class="rounded-xl bg-secondary px-4 py-3 text-sm">
                <b class="font-semibold tabular-nums">{{ stock?.availableQuantity ?? p.stockQuantity }}</b> available
                @if (stock) {
                  <span class="block text-xs text-muted-foreground">
                    {{ stock.quantity }} on hand · {{ stock.reservedQuantity }} reserved by orders
                  </span>
                }
              </p>
              <div class="flex gap-2">
                <input
                  #amount
                  class="input"
                  type="number"
                  min="1"
                  placeholder="Units"
                  aria-label="Units to add"
                  (keydown.enter)="$event.preventDefault(); restock(amount)"
                />
                <button type="button" class="btn btn-outline" [disabled]="adding.isPending()" (click)="restock(amount)">
                  Add stock
                </button>
              </div>
            } @else {
              <app-field label="Stock" [error]="form.error(f.stockQuantity)">
                <input class="input" type="number" [formField]="f.stockQuantity" />
              </app-field>
            }
          </section>

          <section class="card p-5" aria-label="Search preview">
            <h2 class="font-semibold">Search preview</h2>
            <div class="mt-3 rounded-xl border p-4">
              <p class="truncate text-xs text-muted-foreground">{{ host }} › products</p>
              <p class="mt-1 truncate text-sm font-medium text-blue-700 dark:text-blue-300">{{ product.name || "Title" }} · Étoile</p>
              <p class="mt-1 line-clamp-3 text-xs text-muted-foreground">
                {{ product.description.slice(0, 155) || "The start of the description." }}
              </p>
            </div>
          </section>
        </div>

        <div
          class="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-20 grid grid-cols-2 gap-3 border-t bg-background p-3 lg:hidden"
        >
          <a routerLink="/admin/products" class="btn btn-outline">Discard</a>
          <button type="submit" class="btn btn-primary" [disabled]="save.isPending()">
            {{ id() ? "Save changes" : "Create" }}
          </button>
        </div>
      </form>

      <dialog appDialog class="dialog" aria-label="Add a photo from the web" [(open)]="urlOpen">
        <h2 class="pr-6 text-lg font-semibold">Add a photo from the web</h2>
        <form class="flex gap-2" (submit)="addUrl($event, url)">
          <input #url class="input" type="url" required placeholder="https://…" aria-label="Address of the photo" />
          <button type="submit" class="btn btn-primary">Add</button>
        </form>
        <p class="text-xs text-muted-foreground">Only use photos you are allowed to show.</p>
      </dialog>
    }
  `,
})
export class AdminProductFormPage {
  private readonly router = inject(Router);

  /** Product to edit. Missing on the "new product" page. */
  readonly id = input<string>();
  /** Product to start a new one from. */
  readonly copy = input<string>();

  protected readonly host = location.host;
  protected readonly formatMoney = formatMoney;
  protected readonly status = statusOf;
  protected readonly urlOpen = signal(false);
  protected readonly uploading = signal(false);

  private readonly source = computed(() => this.id() ?? this.copy());
  protected readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));
  protected readonly existing = injectQuery(() => ({
    queryKey: ["product", this.source()],
    queryFn: () => getProduct(this.source()!),
    enabled: Boolean(this.source()),
  }));
  protected readonly inventory = injectQuery(() => ({
    queryKey: ["admin", "inventory", this.id()],
    queryFn: () => getInventory(this.id()!),
    enabled: Boolean(this.id()),
    retry: false,
  }));
  private readonly extras = injectQuery(() => ({
    queryKey: ["product-extras", this.id()],
    queryFn: () => getProductExtras(this.id()!),
    enabled: Boolean(this.id()),
    retry: false,
  }));
  /** Words other products use already, so that the filters of the shop stay short. */
  private readonly facets = injectQuery(() => ({ queryKey: ["facets", {}], queryFn: () => getProductFacets({}) }));

  protected readonly form = zodForm(ProductFormSchema, EMPTY, {
    rules: (path) => readonly(path.sku, () => Boolean(this.id())),
  });

  protected readonly variants = computed(() => this.extras.data()?.variants ?? []);
  protected readonly margin = computed(() => {
    const { price, costPrice } = this.form.model();
    return price > 0 && costPrice ? `${((100 * (price - costPrice)) / price).toFixed(1)}%` : "—";
  });
  protected readonly statusText = computed(() => {
    const p = this.id() ? this.existing.data() : undefined;
    if (!p) return auth.isAdmin() ? "Goes live when you create it." : "Our team checks it before it goes live.";
    if (!p.active) return "Hidden from the shop.";
    if (p.approvalStatus === "APPROVED") {
      return auth.isAdmin() ? "Customers can see and buy it." : "Customers can see and buy it. A change is checked again first.";
    }
    return "Goes live when it is approved.";
  });

  protected readonly save = injectChange({
    send: ({ sku, name, description, categoryId, price, stockQuantity, costPrice, images, ...details }: Values) => {
      const id = this.id();
      const attributes: Record<string, unknown> = { ...this.existing.data()?.attributes, ...details };
      for (const [key, value] of Object.entries(details)) {
        if (!value || (Array.isArray(value) && !value.length)) delete attributes[key];
      }
      const product = {
        ...{ sku, name, description, categoryId, price, stockQuantity, attributes },
        costPrice: costPrice ?? 0,
        imageUrls: images,
      };
      return id ? updateProduct(id, product) : createProduct(product);
    },
    done: () => (this.id() ? "Product updated" : "Product created"),
    failed: "Failed",
    reload: [["product"], ["product-extras"], ["products"], ["facets"], ["admin"]],
    then: () => void this.router.navigateByUrl("/admin/products", { replaceUrl: true }),
  });
  protected readonly activate = injectChange({
    send: (active: boolean) => setProductActive(this.id()!, active),
    done: (p) => (p.active ? "Product is active" : "Product is archived"),
    failed: "Failed",
    reload: [["product"], ["products"], ["admin"]],
  });
  protected readonly adding = injectChange({
    send: (quantity: number) => addStock(this.id()!, quantity),
    done: () => "Stock added",
    failed: "Failed",
    reload: [["product"], ["admin"]],
  });

  constructor() {
    let shown: string | undefined;
    effect(() => {
      const p = this.existing.data();
      const page = `${this.id()} ${this.copy()}`;
      // Loading it again must not throw away what was typed.
      if (!p || shown === page) return;
      shown = page;
      const { sku, name, description, categoryId, price, stockQuantity, imageUrls } = p;
      const { compareAtPrice = null, weight = null, ...details } = p.attributes ?? {};
      this.form.reset({
        ...EMPTY,
        ...{ name, description, categoryId, price, compareAtPrice, weight },
        costPrice: p.costPrice || null,
        images: imageUrls ?? [],
        ...Object.fromEntries(Object.entries(details).filter(([key]) => key in EMPTY)),
        ...(this.id() ? { sku, stockQuantity } : {}),
      });
    });
  }

  protected known(facet: "brands" | "materials" | "colours" | "features") {
    return this.facets.data()?.[facet].map((f) => f.value) ?? [];
  }

  protected variantName({ attributes, name }: Product) {
    return [attributes?.colours?.join(", "), attributes?.edition].filter(Boolean).join(" / ") || name;
  }

  protected set(changes: Partial<Values>) {
    this.form.model.update((values) => ({ ...values, ...changes }));
  }

  private addImages(images: string[]) {
    this.set({ images: [...new Set([...this.form.model().images, ...images])] });
  }

  protected removeImage(image: string) {
    this.set({ images: this.form.model().images.filter((i) => i !== image) });
  }

  protected makeCover(image: string) {
    this.set({ images: [...new Set([image, ...this.form.model().images])] });
  }

  protected addUrl(event: Event, box: HTMLInputElement) {
    event.preventDefault();
    this.addImages([box.value.trim()]);
    box.value = "";
    this.urlOpen.set(false);
  }

  protected async upload(box: HTMLInputElement) {
    this.uploading.set(true);
    try {
      for (const file of Array.from(box.files ?? [])) this.addImages([await uploadImage(await shrinkPhoto(file))]);
    } catch (error) {
      toast.error(errorMessage(error, "This photo could not be added"));
    } finally {
      box.value = "";
      this.uploading.set(false);
    }
  }

  protected restock(box: HTMLInputElement) {
    if (box.valueAsNumber > 0) this.adding.mutate(box.valueAsNumber);
    box.value = "";
  }
}
