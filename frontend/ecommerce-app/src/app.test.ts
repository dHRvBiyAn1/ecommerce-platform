import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { Location } from "@angular/common";
import { Router, provideRouter } from "@angular/router";
import { QueryClient, provideTanStackQuery } from "@tanstack/angular-query";
import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it, vi } from "vitest";
import { App } from "@/app";
import { routes } from "@/app.routes";
import { auth } from "@/stores/auth";
import { CUSTOMER_TOKEN, open } from "@/test/open";
import { server } from "@/test/server";

const seller = `eyJhbGciOiJub25lIn0.${btoa(JSON.stringify({ sub: "s-1", roles: ["ROLE_SELLER"] }))}.signature`;

it("sends a guest to the login page and remembers where they wanted to go", async () => {
  server.use(http.get("*/providers", () => HttpResponse.json([])));

  await open("/checkout?coupon=SAVE10", routes);

  expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  expect(TestBed.inject(Location).getState()).toMatchObject({ from: "/checkout?coupon=SAVE10" });
});

it.each(["/products", "/cart", "/checkout", "/account/saved", "/admin/users", "/admin/returns", "/admin/orders/order-1"])("does not let a seller open %s", async (url) => {
  auth.setAccessToken(seller);
  server.use(http.get("*/api/v1/cart", () => HttpResponse.json({ items: [] })));

  await open(url, routes);

  expect(screen.getByRole("heading", { name: "Access Restricted" })).toBeInTheDocument();
});

it("shows a customer their saved products", async () => {
  auth.setAccessToken(CUSTOMER_TOKEN);
  server.use(
    http.get("*/api/v1/cart", () => HttpResponse.json({ items: [] })),
    http.get("*/api/v1/categories", () => HttpResponse.json([])),
    http.get("*/api/v1/products/wishlist", () =>
      HttpResponse.json([{ id: "p-1", sku: "L", name: "Lamp", price: 100, stockQuantity: 3, active: true }]),
    ),
  );

  await open("/account/saved", routes);

  expect(await screen.findByText("Lamp")).toBeInTheDocument();
});

it("shows a way out when a page crashes, and can try again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  let broken = true;
  @Component({ template: "{{ text() }}" })
  class Page {
    text() {
      if (broken) throw new Error("broken page");
      return "Recovered";
    }
  }
  TestBed.configureTestingModule({
    rethrowApplicationErrors: false,
    providers: [provideRouter([{ path: "", component: Page }]), provideTanStackQuery(() => new QueryClient())],
  });
  TestBed.createComponent(App);
  TestBed.inject(Router).initialNavigation();

  expect(await screen.findByRole("heading", { name: "Something snapped." })).toBeInTheDocument();
  broken = false;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));

  expect(await screen.findByText("Recovered")).toBeInTheDocument();
});
