import { screen, waitFor, within } from "@testing-library/dom";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { HomePage } from "./home";
import { INFO, InfoPage } from "./info";

it("fills the home page with real counts and hides a shelf without products", async () => {
  const lamp = { id: "p-1", sku: "L", name: "Lamp", categoryId: "cat-home", price: 900, stockQuantity: 9 };
  server.use(
    http.get("*/api/v1/categories", () => HttpResponse.json([{ id: "cat-home", name: "Home" }])),
    http.get("*/api/v1/products/facets", () =>
      HttpResponse.json({ categories: [{ value: "cat-home", count: 7 }], brands: [{ value: "Fold", count: 7 }] }),
    ),
    http.get("*/api/v1/products/browse", ({ request }) =>
      HttpResponse.json({ content: new URL(request.url).searchParams.has("onSale") ? [] : [lamp] }),
    ),
  );
  await open("/", [{ path: "", component: HomePage }]);

  const shelf = await screen.findByRole("region", { name: "New in the shop" });
  expect(await within(shelf).findByRole("link", { name: "Lamp" })).toHaveAttribute("href", "/products/p-1");
  expect(await screen.findByText("7 products")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByRole("region", { name: "On sale" })).toBeNull());
});

it.each(Object.keys(INFO))("shows the %s page with links to the others", async (page) => {
  await open(`/${page}`, [{ path: page, component: InfoPage, data: { page } }]);
  expect(screen.getByRole("heading", { level: 1, name: INFO[page].title })).toBeInTheDocument();
  expect(screen.getByRole("navigation").querySelectorAll("a")).toHaveLength(Object.keys(INFO).length);
});
