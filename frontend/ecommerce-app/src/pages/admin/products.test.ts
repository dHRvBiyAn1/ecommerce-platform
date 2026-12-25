import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import type { Product } from "@/api/types";
import { auth } from "@/stores/auth";
import { open } from "@/test/open";
import { server } from "@/test/server";
import { AdminProductsPage, trend } from "./products";

const admin = `eyJhbGciOiJub25lIn0.${btoa(JSON.stringify({ sub: "a-1", roles: ["ROLE_ADMIN"] }))}.signature`;
const names = [
  http.get("*/api/admin/users", () =>
    HttpResponse.json({
      data: {
        content: [
          { id: "a-1", displayName: "Boss", email: "boss@x.in", roles: ["ROLE_ADMIN"] },
          { id: "s-1", displayName: "Ravi", email: "ravi@x.in", roles: ["ROLE_SELLER"] },
          { id: "s-2", displayName: "Meera", email: "meera@x.in", roles: ["ROLE_SELLER"] },
        ],
      },
    }),
  ),
  http.get("*/api/admin/seller-applications", ({ request }) =>
    HttpResponse.json({
      data: {
        content: new URL(request.url).searchParams.get("status") === "APPROVED" ? [{ userId: "s-1", businessName: "Ravi Lights" }] : [],
      },
    }),
  ),
];
const product = (id: string, name: string, more: Partial<Product> = {}) =>
  ({ id, sku: id, name, categoryId: "c", price: 300, stockQuantity: 50, active: true, approvalStatus: "APPROVED", ...more }) as Product;

it("counts, sorts by sales, filters by stock and archives the ticked products", async () => {
  auth.setAccessToken(admin);
  const lists: Record<string, Product[]> = {
    APPROVED: [product("a", "Apron"), product("b", "Board", { stockQuantity: 0 }), product("c", "Cup", { stockQuantity: 2 })],
    PENDING: [product("d", "Dock", { approvalStatus: "PENDING" })],
    REJECTED: [product("e", "Easel", { approvalStatus: "REJECTED", active: false })],
  };
  const archived: string[] = [];
  server.use(
    ...names,
    http.get("*/api/v1/categories", () => HttpResponse.json([{ id: "c", name: "Kitchen" }])),
    http.get("*/api/v1/products/admin/by-status", ({ request }) =>
      HttpResponse.json({ content: lists[new URL(request.url).searchParams.get("status")!] }),
    ),
    http.get("*/api/v1/orders/admin/sales", () =>
      HttpResponse.json({ data: [{ productId: "b", sold: 30, daily: Array(30).fill(1) }] }),
    ),
    http.put("*/api/v1/products/admin/:id/active", ({ params, request }) => {
      archived.push(`${params["id"]} ${new URL(request.url).searchParams.get("active")}`);
      return HttpResponse.json({});
    }),
  );
  await open("/", [{ path: "", component: AdminProductsPage }]);

  const table = await screen.findByRole("table");
  await waitFor(() => expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Board"));
  expect(screen.getByRole("button", { name: "Active 3" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Draft 1" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Archived 1" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Out of stock 1 losing ~₹300(\.00)? \/ day/ })).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: /^Low stock/ }));
  expect(within(table).getAllByRole("row")).toHaveLength(2);
  await userEvent.click(within(table).getByRole("checkbox", { name: "Select Cup" }));
  await userEvent.click(screen.getByRole("button", { name: "Archive" }));
  await waitFor(() => expect(archived).toEqual(["c false"]));
  await waitFor(() => expect(screen.queryByText("1 selected")).toBeNull());
});

it("shows admins the seller of each product, to search, sort and open", async () => {
  auth.setAccessToken(admin);
  const list = [
    product("a", "Apron", { sellerId: "s-1" }),
    product("b", "Board", { sellerId: "s-2" }),
    product("c", "Cup", { sellerId: "a-1" }),
    product("d", "Dock", { sellerId: "gone" }),
  ];
  server.use(
    ...names,
    http.get("*/api/v1/categories", () => HttpResponse.json([])),
    http.get("*/api/v1/products/admin/by-status", ({ request }) =>
      HttpResponse.json({ content: request.url.includes("APPROVED") ? list : [] }),
    ),
    http.get("*/api/v1/orders/sales", () => HttpResponse.json({ data: [] })),
  );
  await open("/", [{ path: "", component: AdminProductsPage }]);

  const table = await screen.findByRole("table");
  // The approved shop name wins over the name of the person.
  expect(await within(table).findByRole("link", { name: "Seller: Ravi Lights" })).toHaveAttribute("href", "/admin/users/s-1");
  expect(within(table).getByRole("link", { name: "Seller: Meera" })).toBeInTheDocument();
  expect(within(table).getByRole("link", { name: "Seller: Étoile (own product)" })).toBeInTheDocument();
  expect(within(table).getByRole("link", { name: "Seller: Unknown seller" })).toBeInTheDocument();

  await userEvent.selectOptions(screen.getByRole("combobox", { name: /^Sort/ }), "Seller");
  expect(within(table).getAllByRole("row").slice(1).map((row) => row.textContent)).toEqual([
    expect.stringContaining("Cup"),
    expect.stringContaining("Board"),
    expect.stringContaining("Apron"),
    expect.stringContaining("Dock"),
  ]);
  await userEvent.type(screen.getByRole("textbox", { name: "Search name, SKU or seller" }), "ravi li");
  expect(within(table).getAllByRole("row")).toHaveLength(2);
});

it("shows sellers only their own products, without a seller column", async () => {
  auth.setAccessToken(`eyJhbGciOiJub25lIn0.${btoa(JSON.stringify({ sub: "s-1", roles: ["ROLE_SELLER"] }))}.signature`);
  // Any other call fails the test.
  server.use(
    http.get("*/api/v1/categories", () => HttpResponse.json([])),
    http.get("*/api/v1/products/seller", () => HttpResponse.json({ content: [product("a", "Apron", { sellerId: "s-1" })] })),
  );
  await open("/", [{ path: "", component: AdminProductsPage }]);

  const table = await screen.findByRole("table");
  expect(within(table).queryByRole("columnheader", { name: "Seller" })).toBeNull();
  expect(screen.queryByRole("link", { name: /^Seller/ })).toBeNull();
});

it("draws thirty days as six points and says when sales fall", () => {
  const daily = [...Array(5).fill(2), ...Array(20).fill(0), ...Array(5).fill(1)];
  expect(trend(daily)).toEqual({ points: "2,2 12.4,18 22.8,18 33.2,18 43.6,18 54,10", falling: true });
  expect(trend([]).falling).toBe(false);
});
