import { screen } from "@testing-library/dom";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { googleAccount } from "@/lib/google-account";
import { auth } from "@/stores/auth";
import { CUSTOMER_TOKEN, open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { LoginPage } from "./login";
import { OAuth2RedirectPage } from "./oauth2-redirect";

const routes = [
  { path: "login", component: LoginPage },
  { path: "oauth2/redirect", component: OAuth2RedirectPage },
  textPage("", "Home"),
];

beforeEach(() => {
  const provider = (id: string, label: string) => ({ id, label, authorizationUrl: `/oauth2/authorization/${id}` });
  server.use(
    http.get("*/auth/providers", () =>
      HttpResponse.json({ password: true, oauth2: true, providers: [provider("google", "Google"), provider("github", "GitHub")] }),
    ),
  );
});

it("offers the last Google account again, by its masked name only", async () => {
  server.use(
    http.get("*/user/profile", () => HttpResponse.json({ data: { id: "user-1", email: "dora@gmail.com", displayName: "Dora" } })),
    http.get("*/v1/cart", () => HttpResponse.json({ items: [] })),
  );
  await open(`/oauth2/redirect#token=${CUSTOMER_TOKEN}&provider=GOOGLE`, routes);
  expect(await screen.findByText("Home")).toBeVisible();
  auth.clear();
  expect(googleAccount.hint()).toBe("d…@gmail.com");
  expect(JSON.stringify({ ...localStorage })).not.toContain("dora");
});

it("skips Google's account list for that account, and shows it for another", async () => {
  googleAccount.remember("dora@gmail.com");
  await open("/login", routes);

  expect(await screen.findByRole("link", { name: "Continue as d…@gmail.com" })).toHaveAttribute("href", "/oauth2/authorization/google");
  expect(screen.getByRole("link", { name: "Use another account" })).toHaveAttribute(
    "href",
    "/oauth2/authorization/google?prompt=select_account",
  );
  expect(screen.queryByRole("link", { name: "Google" })).toBeNull();
  expect(screen.getByRole("link", { name: "GitHub" })).toBeVisible();
});

it("does not sign in a blocked user", async () => {
  await open("/oauth2/redirect#error=account_disabled", routes);

  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(auth.isAuthenticated()).toBe(false);
});
