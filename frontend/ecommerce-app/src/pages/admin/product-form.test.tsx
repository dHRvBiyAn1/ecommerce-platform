import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { getProduct, listCategories, updateProduct } from "@/api/products";
import type { Product } from "@/api/types";
import { renderWithProviders } from "@/test/render";
import { AdminProductFormPage } from "./product-form";

vi.mock("@/api/products");

it("replaces the first image and keeps the others", async () => {
  vi.mocked(listCategories).mockResolvedValue([]);
  vi.mocked(getProduct).mockResolvedValue({
    id: "p-1",
    sku: "SKU-1",
    name: "Desk",
    description: "A standing desk",
    categoryId: "c-1",
    price: 10,
    stockQuantity: 5,
    imageUrls: ["https://example.test/old.png", "https://example.test/side.png"],
    sellerId: "s-1",
    active: true,
    approvalStatus: "PENDING",
  });
  vi.mocked(updateProduct).mockResolvedValue({} as Product);

  renderWithProviders(
    <Routes>
      <Route path="/admin/products/:id" element={<AdminProductFormPage />} />
      <Route path="/admin/products" element={<p>Product list</p>} />
    </Routes>,
    { initialEntries: ["/admin/products/p-1"] },
  );

  const image = await screen.findByDisplayValue("https://example.test/old.png");
  await userEvent.clear(image);
  await userEvent.type(image, "https://example.test/new.png");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() =>
    expect(updateProduct).toHaveBeenCalledWith(
      "p-1",
      expect.objectContaining({
        imageUrls: ["https://example.test/new.png", "https://example.test/side.png"],
      }),
    ),
  );
});
