import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import client from "@/api/client";
import { listCategories } from "@/api/products";
import { auth } from "@/stores/auth";
import { CUSTOMER_TOKEN } from "@/test/open";
import { server } from "@/test/server";

it("calls the API under /api when no other address is set", async () => {
  let path = "";
  server.use(
    http.get("*/v1/categories", ({ request }) => {
      path = new URL(request.url).pathname;
      return HttpResponse.json([]);
    }),
  );

  await listCategories();

  expect(path).toBe("/api/v1/categories");
});

it("gets a new token once and repeats the request when the old token has run out", async () => {
  auth.setAccessToken("old");
  let refreshes = 0;
  server.use(
    http.get("*/orders", ({ request }) =>
      request.headers.get("Authorization") === "Bearer new"
        ? HttpResponse.json("ok")
        : HttpResponse.json({ message: "expired" }, { status: 401 }),
    ),
    http.post("*/auth/token", () => {
      refreshes += 1;
      return HttpResponse.json({ data: { accessToken: "new" } });
    }),
  );

  const answers = await Promise.all([client.get("/orders"), client.get("/orders")]);

  expect(answers.map((a) => a.data)).toEqual(["ok", "ok"]);
  expect(refreshes).toBe(1);
});

it("keeps the user signed in when the server says 403", async () => {
  auth.setAccessToken(CUSTOMER_TOKEN);
  server.use(http.get("*/admin/users", () => HttpResponse.json({ message: "Access denied" }, { status: 403 })));

  await expect(client.get("/admin/users")).rejects.toThrow("Access denied");
  expect(auth.accessToken()).toBe(CUSTOMER_TOKEN);
});
