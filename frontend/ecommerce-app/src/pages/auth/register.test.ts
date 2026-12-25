import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { CUSTOMER_TOKEN, open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { RegisterPage } from "./register";

it("signs up only with a valid mobile number, and sends it", async () => {
  const sent: unknown[] = [];
  const profile = { id: "user-1", email: "ada@example.test", displayName: "Ada" };
  server.use(
    http.post("*/auth/register", async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json({ data: profile }, { status: 201 });
    }),
    http.post("*/auth/token", () => HttpResponse.json({ data: { accessToken: CUSTOMER_TOKEN } })),
    http.get("*/user/profile", () => HttpResponse.json({ data: profile })),
    http.get("*/v1/cart", () => HttpResponse.json({ items: [] })),
  );
  await open("/register", [{ path: "register", component: RegisterPage }, textPage("", "Home")]);

  await userEvent.type(screen.getByLabelText("Display name"), "Ada");
  await userEvent.type(screen.getByLabelText("Email"), "ada@example.test");
  await userEvent.type(screen.getByLabelText("Password"), "ValidPass123");
  const phone = screen.getByLabelText("Mobile number");
  await userEvent.type(phone, "12345");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByText("Enter a valid mobile number")).toBeVisible();
  expect(sent).toHaveLength(0);

  await userEvent.clear(phone);
  await userEvent.type(phone, "98765 43210");
  await userEvent.click(screen.getByRole("button", { name: "Create account" }));
  expect(await screen.findByText("Home")).toBeVisible();
  expect(sent).toEqual([{ displayName: "Ada", email: "ada@example.test", phone: "98765 43210", password: "ValidPass123" }]);
});
