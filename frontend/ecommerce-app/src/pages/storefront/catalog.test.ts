import { Location } from "@angular/common";
import { TestBed } from "@angular/core/testing";
import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import type { Product } from "@/api/types";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
import { saved } from "@/stores/saved";
import { CUSTOMER_TOKEN, open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { CatalogPage } from "./catalog";

const routes = [
  { path: "products", component: CatalogPage },
  textPage("login", "Login page"),
];
const product = (id: string, name: string, more: Partial<Product> = {}) =>
  ({ id, sku: id, name, categoryId: "cat-bags", price: 900, stockQuantity: 9, ...more }) as Product;
const items = [
  product("p-1", "Tote", { attributes: { brand: "Fold", compareAtPrice: 1200 } }),
  product("p-2", "Pouch", { ratingAverage: 4.5, ratingCount: 2 }),
];
let asked: URLSearchParams;

beforeEach(() => {
  server.use(
    http.get("*/api/v1/categories", () =>
      HttpResponse.json([
        { id: "cat-bags", name: "Bags", description: "Totes and pouches." },
        { id: "cat-home", name: "Home" },
      ]),
    ),
    http.get("*/api/v1/products/facets", () =>
      HttpResponse.json({
        categories: [
          { value: "cat-bags", count: 2 },
          { value: "cat-home", count: 1 },
        ],
        brands: [{ value: "Fold", count: 1 }],
        features: [],
        colours: [],
        materials: [],
        lowestPrice: 100,
        highestPrice: 2000,
      }),
    ),
    http.get("*/api/v1/products/browse", ({ request }) => {
      asked = new URL(request.url).searchParams;
      return HttpResponse.json({ content: items, totalElements: 12, totalPages: 2 });
    }),
  );
});

it("keeps every filter in the address and takes each one off again", async () => {
  await open("/products?category=cat-bags&page=1", routes);
  expect(await screen.findByRole("heading", { name: /^Bags/ })).toBeInTheDocument();
  const filters = within(screen.getByRole("complementary", { name: "Filters" }));

  await userEvent.click(await filters.findByRole("checkbox", { name: /Home/ }));
  await userEvent.click(filters.getByRole("checkbox", { name: /Fold/ }));
  await userEvent.click(filters.getByRole("switch", { name: "In stock only" }));

  await waitFor(() => expect(asked.get("inStock")).toBe("true"));
  expect(asked.getAll("category")).toEqual(["cat-bags", "cat-home"]);
  expect(asked.getAll("brand")).toEqual(["Fold"]);
  expect(asked.get("page")).toBe("0");
  expect(TestBed.inject(Location).path()).toBe(
    "/products?category=cat-bags&category=cat-home&brand=Fold&inStock=true",
  );

  await userEvent.click(screen.getAllByRole("button", { name: "Remove filter Bags" })[0]);
  await userEvent.click(screen.getAllByRole("button", { name: "Remove filter In stock only" })[0]);
  await waitFor(() => expect(TestBed.inject(Location).path()).toBe("/products?category=cat-home&brand=Fold"));
});

it("sorts a search by the best match and says which word it used", async () => {
  server.use(
    http.get("*/api/v1/products/facets", () =>
      HttpResponse.json({ categories: [], brands: [], features: [], colours: [], materials: [], searchedFor: "lamp" }),
    ),
  );
  await open("/products?keyword=lmap", routes);
  expect(await screen.findByRole("heading", { name: /^Results for “lamp”/ })).toBeInTheDocument();
  expect(screen.getByText("We found nothing for “lmap”.")).toBeInTheDocument();
  expect(asked.get("keyword")).toBe("lmap");
  expect(asked.get("sort")).toBe("relevance");
});

it("does not offer the best match without a search", async () => {
  await open("/products?sort=relevance", routes);
  await screen.findByRole("heading", { name: /^All products/ });
  await waitFor(() => expect(asked.get("sort")).toBe("createdAt,desc"));
  expect(screen.queryByRole("option", { name: "Best match" })).toBeNull();
});

it("shows the reduction and the rating, adds to the cart and compares", async () => {
  await open("/products", routes);
  expect(await screen.findByText("-25%")).toBeInTheDocument();
  expect(screen.getByText(/4\.5 \(2\)/)).toBeInTheDocument();
  expect(screen.getByText("No reviews")).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Add Tote to cart" }));
  expect(cart.lines()).toMatchObject([{ productId: "p-1", quantity: 1 }]);

  await userEvent.click(screen.getByRole("button", { name: "Compare Tote" }));
  expect(screen.getByRole("button", { name: "Compare" })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Compare Pouch" }));
  await userEvent.click(screen.getByRole("button", { name: "Compare" }));
  expect(within(screen.getByRole("dialog", { name: "Compare products" })).getByText("Fold")).toBeInTheDocument();
});

it("saves a product for a customer and undoes it when the server refuses", async () => {
  auth.setAccessToken(CUSTOMER_TOKEN);
  let works = true;
  server.use(
    http.put("*/api/v1/products/wishlist/p-1", () => new HttpResponse(null, { status: works ? 204 : 500 })),
    http.delete("*/api/v1/products/wishlist/p-1", () => new HttpResponse(null, { status: 204 })),
  );
  await open("/products", routes);
  const heart = await screen.findByRole("button", { name: "Save Tote" });

  await userEvent.click(heart);
  expect(heart).toHaveAttribute("aria-pressed", "true");
  await userEvent.click(heart);
  works = false;
  await userEvent.click(heart);
  await waitFor(() => expect(heart).toHaveAttribute("aria-pressed", "false"));
  expect(saved.items()).toEqual([]);
});
