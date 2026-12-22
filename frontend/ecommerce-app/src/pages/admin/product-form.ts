import { Component, effect, inject, input } from "@angular/core";
import { FormField, readonly } from "@angular/forms/signals";
import { Router, RouterLink } from "@angular/router";
import { LucideChevronLeft } from "@lucide/angular";
import { injectQuery } from "@tanstack/angular-query";
import { z } from "zod";
import { createProduct, getProduct, listCategories, updateProduct } from "@/api/products";
import { Field } from "@/components/field";
import { ProductArt } from "@/components/product-art";
import { Spinner } from "@/components/spinner";
import { injectChange } from "@/lib/change";
import { zodForm } from "@/lib/zod-form";

const Schema = z.object({
  sku: z.string().min(2),
  name: z.string().min(2),
  description: z.string().min(10),
  categoryId: z.string().min(1),
  price: z.coerce.number().positive(),
  stockQuantity: z.coerce.number().int().nonnegative(),
  imageUrl: z.string().url().or(z.literal("")),
});

@Component({
  selector: "app-admin-product-form",
  imports: [Field, FormField, LucideChevronLeft, ProductArt, RouterLink, Spinner],
  template: `
    @if (existing.isLoading()) {
      <app-spinner />
    } @else if (existing.error(); as error) {
      <p class="text-sm text-destructive">Could not open this product: {{ error.message }}</p>
    } @else {
      @let product = form.model();
      <div class="space-y-8">
        <a
          routerLink="/admin/products"
          class="inline-flex items-center gap-1 text-xs uppercase tracking-[0.18em] text-muted-foreground hover:text-accent"
        >
          <svg lucideChevronLeft class="h-3 w-3"></svg> Products
        </a>

        <h1 class="font-display text-3xl font-semibold tracking-tight">{{ id() ? "Edit product" : "New product" }}</h1>

        <form class="grid gap-8 lg:grid-cols-[1fr_22rem]" (submit)="form.submit($event, save.mutate)">
          <div class="card space-y-5 p-6">
            <div class="grid gap-4 sm:grid-cols-2">
              <app-field label="SKU" [error]="form.error(form.fields.sku)">
                <input class="input" placeholder="ABC-001" [formField]="form.fields.sku" />
              </app-field>
              <app-field label="Category" [error]="form.error(form.fields.categoryId)">
                <select class="select" [formField]="form.fields.categoryId">
                  <option value="" disabled>Choose…</option>
                  @for (c of categories.data(); track c.id) {
                    <option [value]="c.id">{{ c.name }}</option>
                  }
                </select>
              </app-field>
              <app-field label="Name" class="sm:col-span-2" [error]="form.error(form.fields.name)">
                <input class="input" placeholder="Linen tote, oat" [formField]="form.fields.name" />
              </app-field>
              <app-field label="Image URL" class="sm:col-span-2" [error]="form.error(form.fields.imageUrl)">
                <input
                  class="input"
                  placeholder="https://images.unsplash.com/photo-..."
                  [formField]="form.fields.imageUrl"
                />
              </app-field>
              <app-field label="Price (INR)" [error]="form.error(form.fields.price)">
                <input class="input" type="number" step="0.01" [formField]="form.fields.price" />
              </app-field>
              <app-field label="Stock" [error]="form.error(form.fields.stockQuantity)">
                <input class="input" type="number" [formField]="form.fields.stockQuantity" />
                @if (id()) {
                  <p class="text-xs text-muted-foreground">
                    Change stock on the
                    <a routerLink="/admin/inventory" class="underline hover:text-accent">Inventory page</a>.
                  </p>
                }
              </app-field>
              <app-field label="Description" class="sm:col-span-2" [error]="form.error(form.fields.description)">
                <textarea
                  class="textarea"
                  rows="6"
                  placeholder="What makes this object worth keeping?"
                  [formField]="form.fields.description"
                ></textarea>
              </app-field>
            </div>

            <div class="flex items-center gap-2 pt-2">
              <button type="submit" class="btn btn-accent" [disabled]="save.isPending()">
                @if (save.isPending()) {
                  <app-spinner />
                } @else {
                  {{ id() ? "Save changes" : "Create" }}
                }
              </button>
              <a routerLink="/admin/products" class="btn btn-outline">Cancel</a>
            </div>
          </div>

          <div class="card h-fit p-6">
            <h2 class="mb-4 font-display text-sm font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Preview
            </h2>
            <app-product-art
              [seed]="product.sku || 'preview'"
              ratio="portrait"
              [label]="product.name || 'Untitled'"
              [imageUrl]="product.imageUrl"
            />
            <div class="mt-4 space-y-1">
              <p class="text-xs uppercase tracking-[0.18em] text-muted-foreground">SKU · {{ product.sku || "—" }}</p>
              <p class="font-display text-base font-semibold tracking-tight">
                {{ product.name || "Untitled product" }}
              </p>
              <p class="text-xs text-muted-foreground">
                Live previewing abstract gradient identity or custom photo if specified.
              </p>
            </div>
          </div>
        </form>
      </div>
    }
  `,
})
export class AdminProductFormPage {
  private readonly router = inject(Router);

  /** Product to edit. Missing on the "new product" page. */
  readonly id = input<string>();

  protected readonly categories = injectQuery(() => ({ queryKey: ["categories"], queryFn: listCategories }));
  protected readonly existing = injectQuery(() => ({
    queryKey: ["product", this.id()],
    queryFn: () => getProduct(this.id()!),
    enabled: Boolean(this.id()),
  }));

  protected readonly form = zodForm(
    Schema,
    { sku: "", name: "", description: "", categoryId: "", price: 0, stockQuantity: 0, imageUrl: "" },
    {
      rules: (path) => {
        readonly(path.sku, () => Boolean(this.id()));
        readonly(path.stockQuantity, () => Boolean(this.id()));
      },
    },
  );

  protected readonly save = injectChange({
    send: ({ imageUrl, ...rest }: z.infer<typeof Schema>) => {
      const id = this.id();
      // The form edits the first image only; keep the others.
      const others = this.existing.data()?.imageUrls?.slice(1) ?? [];
      const product = { ...rest, imageUrls: imageUrl ? [imageUrl, ...others] : others };
      return id ? updateProduct(id, product) : createProduct(product);
    },
    done: () => (this.id() ? "Product updated" : "Product created"),
    failed: "Failed",
    reload: [["product"], ["admin", "product-approvals"], ["admin", "my-products"]],
    then: () => void this.router.navigateByUrl("/admin/products", { replaceUrl: true }),
  });

  constructor() {
    effect(() => {
      const p = this.existing.data();
      if (!p) return;
      const { sku, name, description, categoryId, price, stockQuantity, imageUrls } = p;
      this.form.reset({
        sku,
        name,
        description,
        categoryId,
        price,
        stockQuantity,
        imageUrl: imageUrls?.[0] ?? "",
      });
    });
  }
}
