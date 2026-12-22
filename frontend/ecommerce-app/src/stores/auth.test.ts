import { expect, it } from "vitest";
import { auth } from "@/stores/auth";

const token = (payload: Record<string, unknown>) => `eyJhbGciOiJub25lIn0.${btoa(JSON.stringify(payload))}.signature`;

it("reads the roles from the access token", () => {
  auth.setAccessToken(token({ sub: "user-1", roles: ["ROLE_SELLER"], exp: Date.now() / 1000 + 60 }));

  expect(auth.isAuthenticated()).toBe(true);
  expect(auth.hasRole("SELLER")).toBe(true);
  expect(auth.hasRole("ROLE_SELLER")).toBe(true);
  expect(auth.isSeller()).toBe(true);
  expect(auth.isAdmin()).toBe(false);
});

it("treats an admin as a seller too", () => {
  auth.setAccessToken(token({ sub: "admin-1", roles: ["ROLE_ADMIN"] }));

  expect(auth.isAdmin()).toBe(true);
  expect(auth.isSeller()).toBe(true);
});

it.each([null, "not-a-jwt", token({ sub: "user-1", exp: 1 })])("is signed out with the token %j", (value) => {
  auth.setAccessToken(value);

  expect(auth.isAuthenticated()).toBe(false);
});
