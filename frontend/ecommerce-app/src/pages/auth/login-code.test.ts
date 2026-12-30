import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { googleAccount } from "@/lib/google-account";
import { auth } from "@/stores/auth";
import { CUSTOMER_TOKEN, open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { LoginPage } from "./login";
import { LoginCodePage } from "./login-code";
import { OAuth2RedirectPage } from "./oauth2-redirect";

const routes = [
  { path: "login", component: LoginPage },
  { path: "login/code", component: LoginCodePage },
  { path: "oauth2/redirect", component: OAuth2RedirectPage },
  textPage("", "Home"),
];
let sent: Record<string, string>[];

beforeEach(() => {
  sent = [];
  server.use(
    http.get("*/auth/providers", () => HttpResponse.json({ password: true, oauth2: true, providers: [] })),
    http.get("*/user/profile", () => HttpResponse.json({ data: { id: "user-1", email: "dora@gmail.com", displayName: "Dora" } })),
    http.get("*/v1/cart", () => HttpResponse.json({ items: [] })),
    http.post("*/auth/token", async ({ request }) => {
      const grant = Object.fromEntries(new URLSearchParams(await request.text()));
      sent.push(grant);
      if (grant.grant_type === "password") return HttpResponse.json({ ticket: "ticket-1" }, { status: 202 });
      if (grant.code === "000000") return HttpResponse.json({ message: "This code is not right." }, { status: 400 });
      if (grant.code === "999999") return HttpResponse.json({ message: "Request could not be processed" }, { status: 401 });
      return HttpResponse.json({ data: { accessToken: CUSTOMER_TOKEN, tokenType: "Bearer" } });
    }),
  );
});

async function typeCode(code: string) {
  const field = await screen.findByLabelText("Code");
  await userEvent.clear(field);
  await userEvent.type(field, `${code}{Enter}`);
}

it("asks for the code after the password and lets nobody in before", async () => {
  await open("/login", routes);
  await userEvent.type(screen.getByLabelText("Email"), "dora@gmail.com");
  await userEvent.type(screen.getByLabelText("Password"), "a-long-password{Enter}");

  expect(await screen.findByRole("heading", { name: "Enter your code" })).toBeVisible();
  expect(auth.isAuthenticated()).toBe(false);

  await typeCode("000000");
  expect(await screen.findByLabelText("Code")).toBeVisible(); // still here, for another try
  expect(auth.isAuthenticated()).toBe(false);

  await typeCode("123456");
  expect(await screen.findByText("Home")).toBeVisible();
  expect(auth.isAuthenticated()).toBe(true);
  expect(sent.slice(1)).toEqual([
    { grant_type: "login_code", ticket: "ticket-1", code: "000000" },
    { grant_type: "login_code", ticket: "ticket-1", code: "123456" },
  ]);
});

it("asks for the code after Google too", async () => {
  await open("/oauth2/redirect#ticket=ticket-2&provider=GOOGLE", routes);
  await typeCode("123456");
  expect(await screen.findByText("Home")).toBeVisible();
  expect(sent).toEqual([{ grant_type: "login_code", ticket: "ticket-2", code: "123456" }]);
  expect(googleAccount.hint()).toBe("d…@gmail.com");
});

it("starts again when the ticket is too old or missing", async () => {
  await open("/oauth2/redirect#ticket=ticket-3&provider=GOOGLE", routes);
  await typeCode("999999");
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
  expect(auth.isAuthenticated()).toBe(false);
});

it("sends a visitor without a ticket to the sign-in page", async () => {
  await open("/login/code", routes);
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeVisible();
});
