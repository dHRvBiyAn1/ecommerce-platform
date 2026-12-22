import { screen } from "@testing-library/dom";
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
  price: 10,
  stockQuantity: 5,
};

it("replaces the first image and keeps the others", async () => {
  let saved: unknown;
  const { id: _, ...unchanged } = desk;
  const imageUrls = ["https://example.test/old.png", "https://example.test/side.png"];
  server.use(
    http.get("*/v1/categories", () => HttpResponse.json([{ id: "c-1", name: "Tech" }])),
    http.get("*/v1/products/p-1", () => HttpResponse.json({ ...desk, imageUrls })),
    http.put("*/v1/products/p-1", async ({ request }) => {
      saved = await request.json();
      return HttpResponse.json(desk);
    }),
  );
  await open("/admin/products/p-1", [
    { path: "admin/products/:id", component: AdminProductFormPage },
    textPage("admin/products", "Product list"),
  ]);

  const image = await screen.findByDisplayValue(imageUrls[0]);
  expect(screen.getByLabelText("SKU")).toHaveAttribute("readonly");
  expect(screen.getByLabelText("Stock")).toHaveAttribute("readonly");
  await userEvent.clear(image);
  await userEvent.type(image, "https://example.test/new.png");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

  expect(await screen.findByText("Product list")).toBeInTheDocument();
  expect(saved).toEqual({ ...unchanged, imageUrls: ["https://example.test/new.png", imageUrls[1]] });
});
