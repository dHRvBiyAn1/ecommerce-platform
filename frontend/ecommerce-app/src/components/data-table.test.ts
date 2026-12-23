import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { type Column, DataTable, TableRow } from "./data-table";

interface Item {
  name: string;
  price: number;
}

@Component({
  imports: [DataTable, TableRow],
  template: `
    <app-data-table [columns]="columns" [searchBy]="name" searchPlaceholder="Search" emptyText="Nothing found">
      <ng-template [appRow]="items()" let-item>
        <td>{{ item.name }}</td>
      </ng-template>
    </app-data-table>
  `,
})
class Page {
  // Item 1 to Item 25. The price goes down while the number goes up.
  items = signal<Item[]>(Array.from({ length: 25 }, (_, i) => ({ name: `Item ${i + 1}`, price: 100 - i })));
  name = (item: Item) => item.name;
  columns: Column<Item>[] = [
    { label: "Name", value: this.name },
    { label: "Price", value: (item) => item.price },
  ];
}

const names = () => screen.getAllByRole("cell").map((cell) => cell.textContent.trim());

it("searches, sorts and shows 20 rows a page", async () => {
  const page = TestBed.createComponent(Page);
  await page.whenStable();
  expect(names()).toHaveLength(20);

  await userEvent.click(screen.getByRole("button", { name: "Next page" }));
  expect(names()).toEqual(["Item 21", "Item 22", "Item 23", "Item 24", "Item 25"]);
  // Loading the rows again, after a change to one of them, stays on the page.
  page.componentInstance.items.update((items) => [...items]);
  await page.whenStable();
  expect(names()[0]).toBe("Item 21");

  const price = screen.getByRole("button", { name: "Price" });
  await userEvent.click(price);
  expect(names()[0]).toBe("Item 1");
  await userEvent.click(price);
  expect(names()[0]).toBe("Item 25");
  expect(screen.getByRole("columnheader", { name: "Price" })).toHaveAttribute("aria-sort", "ascending");

  await userEvent.type(screen.getByRole("textbox", { name: "Search" }), "item 2");
  expect(names()).toEqual(["Item 25", "Item 24", "Item 23", "Item 22", "Item 21", "Item 20", "Item 2"]);
  await userEvent.type(screen.getByRole("textbox", { name: "Search" }), "x");
  expect(names()).toEqual(["Nothing found"]);
});
