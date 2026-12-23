import { expect, it } from "vitest";
import { readProducts } from "@/components/import-products";
import { parseCsv, toCsv } from "./csv";

it("reads back what it wrote, and stops spreadsheet formulas", () => {
  const rows = [
    ["name", "note"],
    ['Mug, "blue"', "two\nlines"],
  ];
  expect(parseCsv(toCsv(rows))).toEqual(rows);
  expect(toCsv([["=HYPERLINK(1)", 5]])).toBe('"\'=HYPERLINK(1)","5"');
  expect(parseCsv("\uFEFFa,b\r\n1,\r\n\r\n")).toEqual([
    ["a", "b"],
    ["1", ""],
  ]);
});

it("turns good rows into products and names what is wrong in the others", () => {
  const file = [
    "Name,sku,price,stock,category,description,brand",
    "Blue mug,MUG-1,499,3,kitchen,A mug for every morning,Kindling",
    "Red mug,MUG-2,free,3,Garden,A mug for every evening,",
  ].join("\n");

  const { ready, problems } = readProducts(file, [{ id: "cat-kitchen", name: "Kitchen" }]);

  expect(ready).toEqual([
    {
      sku: "MUG-1",
      name: "Blue mug",
      description: "A mug for every morning",
      categoryId: "cat-kitchen",
      price: 499,
      stockQuantity: 3,
      attributes: { brand: "Kindling" },
    },
  ]);
  expect(problems).toEqual(["Row 3: check category, price"]);
});
