import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, expect, it } from "vitest";
import type { Review } from "@/api/reviews";
import type { Product } from "@/api/types";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
import { CUSTOMER_TOKEN, open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { ProductDetailPage } from "./product-detail";

const routes = [
  { path: "products/:id", component: ProductDetailPage },
  textPage("checkout", "Checkout page"),
  textPage("login", "Login page"),
];
const tote = (id: string, colour: string, edition: string, price: number) =>
  ({
    id,
    sku: id.toUpperCase(),
    name: `Tote ${id}`,
    description: "Heavy linen.",
    categoryId: "cat-bags",
    price,
    stockQuantity: 3,
    attributes: { colours: [colour], edition, family: "tote", compareAtPrice: 250 },
  }) as Product;
const variants = [
  tote("oat", "Beige", "Standard", 200),
  tote("sage", "Green", "Standard", 210),
  tote("oat-l", "Beige", "Large", 300),
];
const review = (id: string, more: Partial<Review> = {}): Review => ({
  id,
  authorName: "Ada Lovelace",
  rating: 4,
  title: "Good bag",
  text: "It holds a lot.",
  recommend: true,
  topics: [],
  helpful: 3,
  notHelpful: 0,
  createdAt: "2026-12-01T10:00:00Z",
  ...more,
});
let canReview: boolean;
let mine: Review | null;
let asked: URLSearchParams;
let sent: unknown;

beforeEach(() => {
  canReview = false;
  mine = null;
  server.use(
    http.get("*/api/v1/categories", () => HttpResponse.json([{ id: "cat-bags", name: "Bags" }])),
    http.get("*/api/v1/products/browse", () =>
      HttpResponse.json({ content: [...variants, { ...tote("pouch", "Red", "", 90), attributes: null }], totalElements: 4 }),
    ),
    http.get("*/api/v1/products/:id/extras", () => HttpResponse.json({ variants, soldLast30Days: 12 })),
    http.get("*/api/v1/products/:id/reviews", ({ request }) => {
      asked = new URL(request.url).searchParams;
      const content = [review("r-1"), ...(mine ? [mine] : [])];
      return HttpResponse.json({
        average: 4,
        count: content.length,
        recommendPercent: 100,
        stars: [0, 0, 0, content.length, 0],
        matching: content.length,
        content,
        mine,
        canReview,
      });
    }),
    http.put("*/api/v1/products/oat/reviews/mine", async ({ request }) => {
      sent = await request.json();
      mine = review("r-2", sent as Partial<Review>);
      return HttpResponse.json(mine);
    }),
    http.get("*/api/v1/products/:id", ({ params }) => {
      const found = variants.find((v) => v.id === params["id"]);
      return found ? HttpResponse.json(found) : new HttpResponse(null, { status: 404 });
    }),
  );
});

const signIn = () => {
  auth.setAccessToken(CUSTOMER_TOKEN);
  auth.setUser({ id: "user-1", email: "ada@example.com", displayName: "Ada" } as never);
  server.use(http.get("*/api/v1/cart", () => HttpResponse.json({ items: [] })));
};

it("switches colour and edition, keeping the other choice where it exists", async () => {
  const user = userEvent.setup();
  await open("/products/oat", routes);

  const colours = await screen.findByRole("group", { name: "Colour" });
  expect(within(colours).getByRole("link", { name: "Beige" })).toHaveAttribute("aria-current", "true");
  expect(within(colours).getByRole("link", { name: "Green" })).toHaveAttribute("href", "/products/sage");
  expect(screen.getByRole("link", { name: /Large/ })).toHaveAttribute("href", "/products/oat-l");
  expect(screen.getByText("Save ₹50")).toBeInTheDocument();
  expect(screen.getByText(/12 sold in the last 30 days/)).toBeInTheDocument();

  await user.click(screen.getByRole("link", { name: /Large/ }));
  expect(await screen.findByRole("heading", { level: 1, name: "Tote oat-l" })).toBeInTheDocument();

  // The other options are not "related", other products are.
  const related = screen.getByRole("region", { name: "You may also like" });
  expect(within(related).getAllByRole("heading", { level: 3 }).map((h) => h.textContent?.trim())).toEqual(["Tote pouch"]);
});

it("adds the chosen quantity, at most the stock, and goes on to checkout", async () => {
  const user = userEvent.setup();
  await open("/products/oat", routes);
  const more = await screen.findByRole("button", { name: "One more" });

  await user.click(more);
  await user.click(more);
  expect(more).toBeDisabled();
  expect(screen.getByRole("button", { name: "Add to cart — ₹600" })).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Buy now" }));
  expect(await screen.findByText("Checkout page")).toBeInTheDocument();
  expect(cart.lines()).toMatchObject([{ productId: "oat", quantity: 3 }]);
});

it("lets a buyer write a review, and filters the reviews", async () => {
  canReview = true;
  signIn();
  const user = userEvent.setup();
  await open("/products/oat", routes);

  await user.click(await screen.findByRole("button", { name: "Write a review" }));
  const form = within(screen.getByRole("dialog", { name: "Write a review" }));
  await user.click(form.getByRole("button", { name: "Save review" }));
  expect(await form.findByText("Please pick the stars")).toBeInTheDocument();

  await user.click(form.getByRole("radio", { name: "5 stars" }));
  await user.type(form.getByLabelText("Title"), "Lovely");
  await user.type(form.getByLabelText("Your review"), "I use it every day.");
  await user.click(form.getByRole("button", { name: "Quality" }));
  await user.click(form.getByRole("button", { name: "Save review" }));

  expect(await screen.findByText("This is your review.")).toBeInTheDocument();
  expect(sent).toEqual({
    authorName: "Ada",
    rating: 5,
    title: "Lovely",
    text: "I use it every day.",
    recommend: true,
    topics: ["QUALITY"],
  });

  await user.click(screen.getByRole("button", { name: "Size" }));
  await waitFor(() => expect(asked.get("topic")).toBe("SIZE"));
  await user.click(screen.getByRole("button", { name: "Change your review" }));
  expect(form.getByLabelText("Title")).toHaveValue("Lovely");
});

it("asks a guest to sign in before a vote, and tells others when they can review", async () => {
  const user = userEvent.setup();
  const page = await open("/products/oat", routes);
  // No vote is sent: an unknown request would fail the test.
  await user.click(await screen.findByRole("button", { name: "Yes · 3" }));
  expect(screen.getByRole("button", { name: "Write a review" })).toBeInTheDocument();

  signIn();
  await page.fixture.whenStable();
  expect(await screen.findByText(/You can write a review when/)).toBeInTheDocument();
});

it("says so when a product is gone", async () => {
  server.use(http.get("*/api/v1/products/:id", () => new HttpResponse(null, { status: 404 })));
  await open("/products/gone", routes);
  expect(await screen.findByText("This product is no longer available.", {}, { timeout: 9000 })).toBeInTheDocument();
}, 10000);
