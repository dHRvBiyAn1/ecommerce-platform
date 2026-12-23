import "@testing-library/jest-dom/vitest";
import { afterAll, afterEach, beforeAll } from "vitest";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
import { compare } from "@/stores/compare";
import { saved } from "@/stores/saved";
import { server } from "./server";

// Browser features that jsdom does not have.
window.matchMedia ??= (() => ({ matches: false, addEventListener() {} })) as never;
window.IntersectionObserver ??= class {
  observe() {}
  disconnect() {}
} as never;
HTMLDialogElement.prototype.showModal ??= function () {
  this.open = true;
};
HTMLDialogElement.prototype.close ??= function () {
  this.open = false;
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));

afterEach(async () => {
  auth.clear();
  await cart.clear();
  saved.clear();
  compare.clear();
  localStorage.clear();
  server.resetHandlers();
});

afterAll(() => server.close());
