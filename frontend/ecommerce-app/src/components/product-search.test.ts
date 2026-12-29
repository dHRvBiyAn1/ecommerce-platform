import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import { open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { ProductSearch } from "./product-search";

const routes = [
  { path: "", component: ProductSearch },
  textPage("products/lamp", "The lamp"),
  textPage("products", "The list"),
];
const found = [
  { id: "lamp", sku: "LAMP", name: "Desk Lamp", price: 900 },
  { id: "shade", sku: "SHADE", name: "Lampshade", price: 300 },
];
let asked: (string | null)[];

beforeEach(async () => {
  asked = [];
  server.use(
    http.get("*/api/v1/products/suggestions", ({ request }) => {
      asked.push(new URL(request.url).searchParams.get("keyword"));
      return HttpResponse.json(found);
    }),
  );
  await open("/", routes);
});
const box = () => screen.getByRole("combobox", { name: "Search products" });

it("suggests products after a short pause and opens one with the keyboard", async () => {
  await userEvent.type(box(), "lam");
  const options = await screen.findAllByRole("option");
  expect(options.map((o) => o.textContent.trim().replace(/\s+/g, " "))).toEqual(["Desk Lamp ₹900", "Lampshade ₹300"]);
  expect(asked).toEqual(["lam"]); // not for every letter
  expect(box()).toHaveAttribute("aria-expanded", "true");

  await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}");
  expect(options[0]).toHaveAttribute("aria-selected", "true");
  expect(box()).toHaveAttribute("aria-activedescendant", options[0].id);
  await userEvent.keyboard("{Enter}");
  expect(await screen.findByText("The lamp")).toBeInTheDocument();
});

it("searches for the text when no suggestion is chosen", async () => {
  await userEvent.type(box(), " lamp ");
  await screen.findAllByRole("option");
  await userEvent.keyboard("{Enter}");
  expect(await screen.findByText("The list")).toBeInTheDocument();
});

it("forgets the chosen suggestion when the shopper types on", async () => {
  await userEvent.type(box(), "lam");
  await screen.findAllByRole("option");
  await userEvent.keyboard("{ArrowDown}p shade{Enter}");
  expect(await screen.findByText("The list")).toBeInTheDocument();
});

it("closes with Escape and opens a suggestion with a click", async () => {
  await userEvent.type(box(), "lam");
  await screen.findAllByRole("option");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("listbox")).toBeNull();
  expect(box()).toHaveValue("lam");

  await userEvent.type(box(), "p");
  await userEvent.click(await screen.findByRole("option", { name: /Desk Lamp/ }));
  expect(await screen.findByText("The lamp")).toBeInTheDocument();
});

it("asks nothing for one letter and stays quiet when the server has a problem", async () => {
  server.use(http.get("*/api/v1/products/suggestions", () => HttpResponse.json({}, { status: 500 })));
  await userEvent.type(box(), "l");
  await new Promise((done) => setTimeout(done, 300));
  expect(asked).toEqual([]);
  await userEvent.type(box(), "a");
  await new Promise((done) => setTimeout(done, 300));
  expect(screen.queryByRole("listbox")).toBeNull();
  await waitFor(() => expect(box()).toHaveAttribute("aria-expanded", "false"));
});
