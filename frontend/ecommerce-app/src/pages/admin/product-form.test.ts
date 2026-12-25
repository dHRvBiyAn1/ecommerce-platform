import { screen, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { AdminProductFormPage } from "./product-form";

const desk = {
  id: "p-1",
  sku: "SKU-1",
  name: "Desk",
  description: "A standing desk",
  categoryId: "c-1",
  price: 100,
  costPrice: 60,
  stockQuantity: 5,
  active: true,
  approvalStatus: "APPROVED",
  imageUrls: ["https://example.test/old.png", "/api/v1/products/images/side"],
  attributes: { brand: "Nord", tags: ["oak", "old"], family: "Desk", voltage: "none" },
};
const pages = [
  { path: "admin/products/new", component: AdminProductFormPage },
  { path: "admin/products/:id", component: AdminProductFormPage },
  textPage("admin/products", "Product list"),
];

function serve() {
  const sent: { method: string; body: unknown }[] = [];
  const save = async ({ request }: { request: Request }) => {
    sent.push({ method: request.method, body: await request.json() });
    return HttpResponse.json(desk);
  };
  server.use(
    http.get("*/v1/categories", () => HttpResponse.json([{ id: "c-1", name: "Tech" }])),
    http.get("*/v1/products/facets", () =>
      HttpResponse.json({ categories: [], brands: [], features: [], colours: [], materials: [] }),
    ),
    http.get("*/v1/products/p-1", () => HttpResponse.json(desk)),
    http.get("*/v1/products/p-1/extras", () => HttpResponse.json({ variants: [], soldLast30Days: 0 })),
    http.get("*/v1/inventory/seller/p-1", () =>
      HttpResponse.json({ quantity: 7, reservedQuantity: 2, availableQuantity: 5, lowStockThreshold: 1 }),
    ),
    http.put("*/v1/products/seller/p-1", save),
    http.post("*/v1/products/seller", save),
  );
  return sent;
}

it("changes a product and keeps what the page does not show", async () => {
  const sent = serve();
  await open("/admin/products/p-1", pages);

  await screen.findByDisplayValue("A standing desk");
  expect(screen.getByLabelText("SKU")).toHaveAttribute("readonly");
  expect(within(screen.getByRole("region", { name: "Pricing" })).getByText("40.0%")).toBeVisible();

  await userEvent.click(screen.getByRole("button", { name: "Make photo 2 the cover" }));
  await userEvent.click(screen.getByRole("button", { name: "Remove old" }));
  await userEvent.type(screen.getByLabelText("Tags"), "sale{Enter}");
  await userEvent.clear(screen.getByLabelText("Brand"));
  await userEvent.type(screen.getByLabelText("Compare-at price (₹)"), "90");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("Has to be higher than the price")).toBeVisible();
  expect(sent).toEqual([]);

  await userEvent.type(screen.getByLabelText("Compare-at price (₹)"), "0");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

  expect(await screen.findByText("Product list")).toBeInTheDocument();
  expect(sent).toEqual([
    {
      method: "PUT",
      body: expect.objectContaining({
        sku: "SKU-1",
        costPrice: 60,
        imageUrls: ["/api/v1/products/images/side", "https://example.test/old.png"],
        attributes: { tags: ["oak", "sale"], family: "Desk", voltage: "none", compareAtPrice: 900 },
      }),
    },
  ]);
});

it("starts a new product from a copy, without its SKU and stock", async () => {
  const sent = serve();
  await open("/admin/products/new?copy=p-1", pages);

  await screen.findByDisplayValue("A standing desk");
  expect(screen.getByLabelText("Stock")).toHaveValue(0);
  await userEvent.type(screen.getByLabelText("SKU"), "SKU-2");
  await userEvent.click(screen.getByRole("button", { name: "Create" }));

  expect(await screen.findByText("Product list")).toBeInTheDocument();
  expect(sent).toEqual([
    { method: "POST", body: expect.objectContaining({ sku: "SKU-2", name: "Desk", stockQuantity: 0 }) },
  ]);
});
