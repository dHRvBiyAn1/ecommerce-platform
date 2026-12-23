import { Component, inject, input, model, signal } from "@angular/core";
import { LucideFileUp } from "@lucide/angular";
import { QueryClient } from "@tanstack/angular-query";
import { createProduct } from "@/api/products";
import type { Category, ProductRequest } from "@/api/types";
import { Dialog } from "@/components/dialog";
import { toast } from "@/components/toaster";
import { parseCsv } from "@/lib/csv";
import { ProductSchema } from "@/lib/product-schema";
import { errorMessage } from "@/lib/utils";

/** Turns the rows of a CSV file into products. The first row names the columns, in any order. */
export function readProducts(text: string, categories: Category[]) {
  const [head = [], ...rows] = parseCsv(text);
  const columns = head.map((name) => name.trim().toLowerCase());
  const ready: ProductRequest[] = [];
  const problems: string[] = [];
  rows.forEach((row, i) => {
    const cell = (name: string) => row[columns.indexOf(name)]?.trim() ?? "";
    const category = cell("category").toLowerCase();
    const found = categories.find((c) => c.id === category || c.name.toLowerCase() === category);
    const parsed = ProductSchema.safeParse({
      sku: cell("sku"),
      name: cell("name"),
      description: cell("description"),
      categoryId: found?.id ?? "",
      price: cell("price"),
      stockQuantity: cell("stock"),
    });
    if (parsed.success) {
      ready.push({ ...parsed.data, attributes: cell("brand") ? { brand: cell("brand") } : undefined });
    } else {
      const fields = new Set(parsed.error.issues.map((issue) => String(issue.path[0])));
      problems.push(`Row ${i + 2}: check ${[...fields].join(", ").replace("categoryId", "category").replace("stockQuantity", "stock")}`);
    }
  });
  return { ready, problems };
}

@Component({
  selector: "app-import-products",
  imports: [Dialog, LucideFileUp],
  template: `
    <dialog appDialog class="dialog max-w-lg" aria-label="Import products" [(open)]="open">
      <h2 class="text-lg font-semibold tracking-tight">Import products</h2>
      <p class="mt-1 text-sm text-muted-foreground">
        A CSV file with these columns: sku, name, description, category, price, stock. A brand column is optional.
      </p>
      <label
        class="mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-secondary"
      >
        <svg lucideFileUp class="size-5 text-muted-foreground"></svg>
        {{ fileName() || "Choose a file" }}
        <input type="file" accept=".csv,text/csv" class="sr-only" (change)="read($event)" />
      </label>
      @if (fileName()) {
        <p class="mt-4 text-sm" role="status">
          {{ ready().length }} ready to add{{ problems().length ? ", " + problems().length + " with a problem" : "" }}.
        </p>
        @if (problems().length) {
          <ul class="mt-2 max-h-40 space-y-1 overflow-auto text-xs text-destructive">
            @for (p of problems(); track $index) {
              <li>{{ p }}</li>
            }
          </ul>
        }
      }
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class="btn btn-outline" (click)="open.set(false)">Close</button>
        <button type="button" class="btn btn-primary" [disabled]="!ready().length || busy()" (click)="add()">
          {{ busy() ? "Adding…" : "Add " + (ready().length || "") + " products" }}
        </button>
      </div>
    </dialog>
  `,
})
export class ImportProducts {
  private readonly client = inject(QueryClient);

  readonly categories = input.required<Category[]>();
  readonly open = model(false);

  protected readonly fileName = signal("");
  protected readonly ready = signal<ProductRequest[]>([]);
  protected readonly problems = signal<string[]>([]);
  protected readonly busy = signal(false);

  protected async read(event: Event) {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0];
    field.value = ""; // so that the same file can be picked again after a fix
    if (!file) return;
    const { ready, problems } = readProducts(await file.text(), this.categories());
    this.fileName.set(file.name);
    this.ready.set(ready);
    this.problems.set(problems);
  }

  protected async add() {
    this.busy.set(true);
    const all = this.ready();
    const failed: string[] = [];
    // One after the other: a big file must not flood the server.
    for (const product of all) {
      try {
        await createProduct(product);
      } catch (err) {
        failed.push(`${product.sku}: ${errorMessage(err, "not added")}`);
      }
    }
    this.busy.set(false);
    this.ready.set([]);
    this.problems.set(failed);
    void this.client.invalidateQueries({ queryKey: ["admin"] });
    if (all.length > failed.length) toast.success(`${all.length - failed.length} products added`);
    if (!failed.length) {
      this.fileName.set("");
      this.open.set(false);
    }
  }
}
