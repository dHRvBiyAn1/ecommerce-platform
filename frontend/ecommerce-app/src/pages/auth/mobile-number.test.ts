import { TestBed } from "@angular/core/testing";
import { Router, provideRouter } from "@angular/router";
import { QueryClient, provideTanStackQuery } from "@tanstack/angular-query";
import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { App } from "@/app";
import { routes } from "@/app.routes";
import { isMobile } from "@/lib/mobile";
import { auth } from "@/stores/auth";
import { CUSTOMER_TOKEN, open } from "@/test/open";
import { server } from "@/test/server";

const token = (claims: object) => `eyJhbGciOiJub25lIn0.${btoa(JSON.stringify({ sub: "user-1", roles: ["ROLE_CUSTOMER"], ...claims }))}.signature`;
const heading = { name: "Your mobile number" };

it("knows Indian numbers in every way to write them, and foreign ones with a country code", () => {
  for (const good of ["98765 43210", "+91 98765-43210", "09876543210", "919876543210", "+44 7911 123456"]) expect(isMobile(good)).toBe(true);
  for (const bad of ["", "12345 67890", "9876543", "+91 12345 67890", "+0 7911 123456"]) expect(isMobile(bad)).toBe(false);
});

it.each(["/", "/account/orders?page=2", "/products/p-1", "/admin", "/login"])("asks for the number first at %s", async (url) => {
  auth.setAccessToken(token({ phone_missing: true }));
  await open(url, routes);
  expect(await screen.findByRole("heading", heading)).toBeVisible();
});

it("goes on to the wanted page with a new token after saving", async () => {
  auth.setAccessToken(token({ phone_missing: true }));
  let taken = true;
  const sent: unknown[] = [];
  server.use(
    http.put("*/user/profile", async ({ request }) => {
      sent.push(await request.json());
      return taken
        ? HttpResponse.json({ message: "This mobile number is already in use. Please enter another one." }, { status: 409 })
        : HttpResponse.json({ data: { id: "user-1", email: "a@example.test", phone: "+919876543210" } });
    }),
    http.post("*/auth/token", () => HttpResponse.json({ data: { accessToken: CUSTOMER_TOKEN } })),
    http.get("*/v1/cart", () => HttpResponse.json({ items: [] })),
    http.get("*/v1/categories", () => HttpResponse.json([])),
    http.get("*/v1/products/wishlist", () => HttpResponse.json([])),
  );
  await open("/account/saved", routes);
  const button = await screen.findByRole("button", { name: "Continue" });
  await userEvent.click(button);
  expect(screen.getByText("Enter a valid mobile number")).toBeVisible();
  expect(sent).toHaveLength(0);

  await userEvent.type(screen.getByLabelText("Mobile number"), "98765 43210");
  await userEvent.click(button);
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(screen.getByRole("heading", heading)).toBeVisible();

  taken = false;
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  await waitFor(() => expect(screen.queryByRole("heading", heading)).toBeNull());
  expect(await screen.findByRole("heading", { name: /Saved/ })).toBeVisible();
  expect(auth.user()?.phone).toBe("+919876543210");
});

it("lets people sign out instead", async () => {
  auth.setAccessToken(token({ phone_missing: true }));
  let loggedOut = false;
  server.use(
    http.post("*/auth/logout", () => {
      loggedOut = true;
      return HttpResponse.json({});
    }),
    http.get("*/v1/*", () => HttpResponse.json([])),
  );
  await open("/", routes);
  await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
  await waitFor(() => expect(screen.queryByRole("heading", heading)).toBeNull());
  expect(loggedOut).toBe(true);
  expect(auth.accessToken()).toBeNull();
});

it("sends a guest to the login page, also when an old token still says the number is missing", async () => {
  server.use(http.get("*/providers", () => HttpResponse.json({ providers: [] })));
  auth.setAccessToken(token({ phone_missing: true, exp: 1 }));
  await open("/mobile-number", routes);
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
});

/** The whole app, because the app itself watches the token. */
async function start(url: string) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      provideTanStackQuery(() => new QueryClient({ defaultOptions: { queries: { retry: false } } })),
    ],
  });
  TestBed.createComponent(App);
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  return router;
}

/** Orders only open with the token that the server gives after the number is saved. */
function serveShop(renewed: () => string) {
  server.use(
    http.get("*/v1/orders*", ({ request }) => {
      const sent = request.headers.get("Authorization");
      if (sent === `Bearer ${CUSTOMER_TOKEN}`) return HttpResponse.json({ data: { content: [], totalElements: 0 } });
      return HttpResponse.json({ message: "Access denied" }, { status: sent?.includes(token({ phone_missing: true })) ? 403 : 401 });
    }),
    http.post("*/auth/token", () => HttpResponse.json({ data: { accessToken: renewed() } })),
    http.get("*/user/profile", () => HttpResponse.json({ data: { id: "user-1", email: "a@example.test" } })),
    http.put("*/user/profile", () => HttpResponse.json({ data: { id: "user-1", email: "a@example.test", phone: "+919876543210" } })),
    http.get("*/auth/providers", () => HttpResponse.json({ providers: [] })),
    http.get("*/v1/cart", () => HttpResponse.json({ items: [] })),
    http.get("*/v1/categories", () => HttpResponse.json([])),
    http.get("*/v1/products/wishlist", () => HttpResponse.json([])),
    http.get("*/v1/notifications/*", () => HttpResponse.json({ data: 0 })),
  );
}

async function saveNumber() {
  await userEvent.type(await screen.findByLabelText("Mobile number"), "98765 43210");
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
}

it("asks for the number when the login renews on an open page, and comes back to that page", async () => {
  let renewed = token({ phone_missing: true });
  serveShop(() => renewed);
  auth.setAccessToken(token({ old: true }));
  const router = await start("/account/orders?page=2");

  expect(await screen.findByRole("heading", heading)).toBeVisible();
  renewed = CUSTOMER_TOKEN;
  await saveNumber();
  await waitFor(() => expect(router.url).toBe("/account/orders?page=2"));
  expect(screen.queryByRole("alert")).toBeNull();
});

it.each(["password", "Google"])("still ends a %s sign-in at the number page and then the wanted page", async (way) => {
  let given = token({ phone_missing: true });
  serveShop(() => given);
  auth.setAccessToken(token({ exp: 1 }));
  const router = await start(way === "Google" ? `/oauth2/redirect#token=${given}&provider=GOOGLE` : "/account/orders");
  if (way === "password") {
    expect(router.url).toBe("/login");
    await userEvent.type(await screen.findByLabelText("Email"), "a@example.test");
    await userEvent.type(screen.getByLabelText("Password"), "ValidPass123");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  }
  expect(await screen.findByRole("heading", heading)).toBeVisible();
  given = CUSTOMER_TOKEN;
  await saveNumber();
  await waitFor(() => expect(router.url).toBe(way === "Google" ? "/" : "/account/orders"));
});
