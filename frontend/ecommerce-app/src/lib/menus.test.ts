import { TestBed } from "@angular/core/testing";
import { Router } from "@angular/router";
import { screen, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it, vi } from "vitest";
import { routes } from "@/app.routes";
import { toast } from "@/components/toaster";
import { type Role, auth } from "@/stores/auth";
import { open } from "@/test/open";
import { server } from "@/test/server";

const TOKEN_ROLES: Record<Role, string[] | null> = {
  guest: null,
  customer: ["ROLE_CUSTOMER"],
  seller: ["ROLE_CUSTOMER", "ROLE_SELLER"],
  admin: ["ROLE_CUSTOMER", "ROLE_ADMIN"],
};
const signIn = (role: Role) => {
  const roles = TOKEN_ROLES[role];
  if (roles) auth.setAccessToken(`x.${btoa(JSON.stringify({ sub: "user-1", roles }))}.x`);
};
const products = Array.from({ length: 6 }, (_, i) => ({
  id: `p-${i}`,
  sku: `S${i}`,
  name: `Lamp ${i}`,
  description: "Bright.",
  categoryId: "c",
  price: 900,
  stockQuantity: 9,
}));
let cartAsked: boolean;

beforeEach(() => {
  cartAsked = false;
  const page = { content: [], totalElements: 0, totalPages: 0 };
  server.use(
    http.get("*/api/v1/cart", () => {
      cartAsked = true;
      return HttpResponse.json({ items: [] });
    }),
    http.get("*/api/v1/products/wishlist", () => HttpResponse.json([])),
    http.get("*/api/v1/categories", () => HttpResponse.json([])),
    http.get("*/api/v1/products/facets", () => HttpResponse.json({ categories: [], brands: [], features: [], colours: [], materials: [] })),
    http.get("*/api/v1/products/browse", () => HttpResponse.json({ content: products, totalElements: 6, totalPages: 1 })),
    http.get("*/api/v1/products/p-0", () => HttpResponse.json(products[0])),
    http.get("*/unread-count", () => HttpResponse.json({ data: 0 })),
    http.get("*/providers", () => HttpResponse.json([])),
    http.get("*/api/v1/orders/*/payouts", () =>
      HttpResponse.json({ data: { sellers: [], open: [], payouts: [], waiting: 0, payable: 0, paid: 0 } }),
    ),
    // Everything else the opened pages ask for does not matter here.
    http.get("*/api/*", () => HttpResponse.json({ ...page, data: page })),
  );
});

const paths = (nav: HTMLElement) => [...nav.querySelectorAll("a")].map((a) => a.getAttribute("href"));
const url = () => TestBed.inject(Router).url;
const refused = () => screen.queryByRole("heading", { name: "Access Restricted" }) !== null;

const CUSTOMER_MENU = ["/account/orders", "/account/saved", "/account/notifications", "/account/profile"];

it.each<[Role, string[]]>([
  ["customer", [...CUSTOMER_MENU, "/account/become-seller"]],
  ["seller", [...CUSTOMER_MENU, "/admin"]],
  ["admin", ["/account/notifications", "/account/profile", "/admin"]],
])("gives a %s the right account menu, in the header and on the account pages", async (role, links) => {
  signIn(role);
  await open("/account/profile", routes);

  expect(paths(screen.getByRole("navigation", { name: "Account" }))).toEqual(links);
  await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
  expect(paths(screen.getByRole("menu"))).toEqual(links);
});

it.each<[Role, string[]]>([
  ["guest", ["/", "/products", "/account/saved", "/cart", "/login"]],
  ["customer", ["/", "/products", "/account/saved", "/cart", "/account/orders"]],
  ["seller", ["/", "/products", "/account/saved", "/cart", "/account/orders"]],
  ["admin", ["/", "/products", "/account/profile"]],
])("gives a %s the right menu on a phone", async (role, links) => {
  signIn(role);
  await open("/", routes);

  expect(paths(screen.getByRole("navigation", { name: "Primary" }))).toEqual(links);
});

it.each<[Role, { cart: boolean; sell: boolean; area?: string }]>([
  ["guest", { cart: true, sell: true }],
  ["customer", { cart: true, sell: true }],
  ["seller", { cart: true, sell: false, area: "My shop" }],
  ["admin", { cart: false, sell: false, area: "Back to admin" }],
])("shows a %s the right buttons around the shop", async (role, sees) => {
  signIn(role);
  await open("/", routes);
  await screen.findAllByRole("link", { name: "Lamp 5" });
  const header = within(screen.getByRole("banner"));
  const footer = within(screen.getByRole("contentinfo"));

  expect(header.queryByRole("link", { name: /^Cart/ }) !== null).toBe(sees.cart);
  expect(header.queryByRole("link", { name: /^Saved products/ }) !== null).toBe(sees.cart);
  expect(footer.queryByText("Saved products") !== null).toBe(sees.cart);
  expect(screen.queryAllByText("Track order")).toHaveLength(sees.cart ? 2 : 0);
  expect(screen.queryByRole("link", { name: "Apply to sell" }) !== null).toBe(sees.sell);
  expect(footer.queryByText("Sell on Étoile") !== null).toBe(sees.sell);
  expect(header.queryByRole("link", { name: "My shop" }) !== null).toBe(sees.area === "My shop");
  expect(header.queryByRole("link", { name: "Back to admin" }) !== null).toBe(sees.area === "Back to admin");
  expect(cartAsked).toBe(sees.cart && role !== "guest");
});

it.each<[Role, boolean, boolean]>([
  ["guest", true, true],
  ["customer", true, true],
  ["seller", true, false],
  ["admin", false, false],
])("lets a %s look at the products with the right buttons", async (role, buys, sell) => {
  signIn(role);
  await open("/products", routes);
  await screen.findByRole("link", { name: "Lamp 5" });

  expect(screen.queryAllByRole("button", { name: /to cart$/ })).toHaveLength(buys ? 6 : 0);
  expect(screen.queryAllByRole("button", { name: /^Save / })).toHaveLength(buys ? 6 : 0);
  expect(screen.queryByText("Sell with us") !== null).toBe(sell);

  await TestBed.inject(Router).navigateByUrl("/products/p-0");
  expect(await screen.findByRole("heading", { level: 1, name: "Lamp 0" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Buy now" }) !== null).toBe(buys);
  expect(screen.queryAllByRole("button", { name: /^Add to cart/ })).toHaveLength(buys ? 2 : 0);
});

it("asks a guest to sign in when they press the heart on a product", async () => {
  const message = vi.spyOn(toast, "error");
  await open("/products", routes);
  await userEvent.click(await screen.findByRole("button", { name: "Save Lamp 0" }));

  expect(message).toHaveBeenCalledWith("Sign in to save products", expect.anything());
  message.mock.lastCall![1]!.action!.onClick();
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
});

it('brings a guest from "Track an order" over the login to their orders', async () => {
  const accessToken = `x.${btoa(JSON.stringify({ sub: "user-1", roles: TOKEN_ROLES.customer }))}.x`;
  server.use(
    http.post("*/auth/token", () => HttpResponse.json({ data: { accessToken } })),
    http.get("*/user/profile", () => HttpResponse.json({ data: { id: "user-1", email: "ada@example.com" } })),
  );
  await open("/help", routes);
  await userEvent.click(screen.getByRole("link", { name: "Track an order" }));
  await userEvent.type(await screen.findByLabelText("Email"), "ada@example.com");
  await userEvent.type(screen.getByLabelText("Password"), "a-long-password");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  await vi.waitFor(() => expect(url()).toBe("/account/orders"));
});

/** Where each role ends up. "refused" is the page that says why. */
it.each<[string, Record<Role, string>]>([
  ["/cart", { guest: "/cart", customer: "/cart", seller: "/cart", admin: "refused" }],
  ["/checkout", { guest: "/login", customer: "/checkout", seller: "/checkout", admin: "refused" }],
  ["/order-success/o-1", { guest: "/login", customer: "/order-success/o-1", seller: "/order-success/o-1", admin: "refused" }],
  ["/account", { guest: "/login", customer: "/account/orders", seller: "/account/orders", admin: "/account/profile" }],
  ["/account/orders", { guest: "/login", customer: "/account/orders", seller: "/account/orders", admin: "/admin/orders" }],
  ["/account/orders/o-1", { guest: "/login", customer: "/account/orders/o-1", seller: "/account/orders/o-1", admin: "/admin/orders/o-1" }],
  ["/account/saved", { guest: "/login", customer: "/account/saved", seller: "/account/saved", admin: "refused" }],
  ["/account/become-seller", { guest: "/login", customer: "/account/become-seller", seller: "refused", admin: "refused" }],
  ["/account/notifications", { guest: "/login", customer: "/account/notifications", seller: "/account/notifications", admin: "/account/notifications" }],
  ["/admin", { guest: "/login", customer: "refused", seller: "/admin", admin: "/admin" }],
  ["/admin/products", { guest: "/login", customer: "refused", seller: "/admin/products", admin: "/admin/products" }],
  ["/admin/orders", { guest: "/login", customer: "refused", seller: "/admin/orders", admin: "/admin/orders" }],
  ["/admin/orders/o-1", { guest: "/login", customer: "refused", seller: "refused", admin: "/admin/orders/o-1" }],
  ["/admin/payouts", { guest: "/login", customer: "refused", seller: "/admin/payouts", admin: "/admin/payouts" }],
  ["/admin/returns", { guest: "/login", customer: "refused", seller: "refused", admin: "/admin/returns" }],
  ["/admin/users/u-1", { guest: "/login", customer: "refused", seller: "refused", admin: "/admin/users/u-1" }],
])("opens %s only for the right roles", async (path, ends) => {
  for (const role of Object.keys(ends) as Role[]) {
    TestBed.resetTestingModule();
    auth.clear();
    signIn(role);
    await open(path, routes);

    expect([role, refused() ? "refused" : url()]).toEqual([role, ends[role]]);
  }
});

it.each<[Role, string, RegExp, string | null]>([
  ["customer", "/admin", /for sellers and admins/, null],
  ["seller", "/admin/users", /not part of a seller account/, "My shop"],
  ["admin", "/checkout", /cannot buy or sell/, "Back to admin"],
])("tells a %s why %s is refused and where to go", async (role, path, text, button) => {
  signIn(role);
  await open(path, routes);
  const card = within(screen.getByRole("heading", { name: "Access Restricted" }).parentElement!);

  expect(card.getByText(text)).toBeInTheDocument();
  expect(card.getAllByRole("link").map((a) => a.textContent.trim())).toEqual([...(button ? [button] : []), "Back to shop"]);
});

it.each<[Role, string[]]>([
  ["seller", ["Dashboard", "Orders", "Payouts", "Products", "Inventory"]],
  [
    "admin",
    ["Dashboard", "Orders", "Returns", "Payouts", "Products", "Customers", "Inventory", "Discounts", "Analytics", "Reviews", "Seller applications", "Product approvals", "Activity log"],
  ],
])("gives a %s the right management menu, with a way back to the shop", async (role, labels) => {
  signIn(role);
  await open("/admin/products", routes);

  const nav = screen.getByRole("navigation", { name: "Admin" });
  expect([...nav.querySelectorAll("a span:first-of-type")].map((a) => a.textContent)).toEqual(labels);
  // One in the side menu, one on top for a phone.
  for (const link of screen.getAllByRole("link", { name: "Back to shop" })) expect(link).toHaveAttribute("href", "/");
  expect(screen.getAllByRole("link", { name: "Back to shop" })).toHaveLength(2);
});
