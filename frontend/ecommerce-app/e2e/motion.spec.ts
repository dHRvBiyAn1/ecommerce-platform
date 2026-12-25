import { expect, type Locator, type Page, test } from "@playwright/test";

const products = Array.from({ length: 8 }, (_, i) => ({
  id: `p-${i}`,
  sku: `SKU-${i}`,
  name: `Lamp ${i}`,
  description: "A lamp.",
  categoryId: "cat-home",
  price: 100,
  stockQuantity: 9,
  ratingAverage: 4,
  ratingCount: 3,
}));

test.beforeEach(async ({ page }) => {
  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.route("**/api/v1/products/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/browse")) return route.fulfill({ json: { content: products, totalElements: 8, totalPages: 1 } });
    if (path.endsWith("/facets")) return route.fulfill({ json: { categories: [], brands: [] } });
    if (path.endsWith("/extras")) return route.fulfill({ json: { variants: [], soldLast30Days: 0 } });
    if (path.endsWith("/reviews")) return route.fulfill({ json: { count: 0, stars: [0, 0, 0, 0, 0], content: [] } });
    return route.fulfill({ json: products.find((p) => path.endsWith(p.id)) });
  });
  // Keeps the names of all parts that moved on their own in a page change.
  await page.addInitScript(() => {
    const moved = new Set<string>();
    Object.assign(window, { moved });
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const transition = start(update);
      transition.ready.then(
        () => {
          for (const a of document.getAnimations()) moved.add((a.effect as KeyframeEffect).pseudoElement ?? "");
        },
        () => {},
      );
      return transition;
    };
  });
});

const moved = (page: Page) =>
  page.evaluate(() => {
    const { moved } = window as unknown as { moved: Set<string> };
    const names = [...moved];
    moved.clear();
    return names;
  });
const PHOTO = "::view-transition-group(photo)";

for (const [device, use] of [
  ["computer", {}],
  ["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
] as const) {
  test.describe(device, () => {
    test.use(use);

    test("a photo grows into its page and back to the same place in the list", async ({ page }) => {
      await page.goto("/products");
      const card = page.locator("app-product-card", { hasText: "Lamp 4" });
      await card.scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => window.scrollY);

      await card.getByRole("link", { name: "Lamp 4" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Lamp 4" })).toBeVisible();
      await expect.poll(() => moved(page)).toContain(PHOTO);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.getByRole("region", { name: "You may also like" })).toBeAttached();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width);

      await page.goBack();
      await expect.poll(() => moved(page)).toContain(PHOTO);
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
    });
  });
}

test("Back and Forward between two products move, another colour does not", async ({ page }) => {
  const [oat, sage] = ["Beige", "Green"].map((colour, i) => ({ ...products[i], attributes: { colours: [colour] } }));
  await page.route("**/api/v1/products/*/extras", (route) => route.fulfill({ json: { variants: [oat, sage] } }));
  await page.goto("/products/p-0");
  await page.getByRole("region", { name: "You may also like" }).getByRole("link", { name: "Lamp 3" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lamp 3" })).toBeVisible();
  await expect.poll(() => moved(page)).toContain(PHOTO);

  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Lamp 0" })).toBeVisible();
  await expect.poll(() => moved(page)).toContain(PHOTO);
  await page.goForward();
  await expect(page.getByRole("heading", { level: 1, name: "Lamp 3" })).toBeVisible();
  await expect.poll(() => moved(page)).toContain(PHOTO);

  await page.goto("/products/p-0");
  await page.getByRole("link", { name: "Green" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lamp 1" })).toBeVisible();
  expect((await moved(page)).filter((name) => name.startsWith("::view-transition"))).toEqual([]);
});

test.describe("a press while the pages fade", () => {
  /** Opens a page and stops in the middle of the fade to the next one. */
  async function fade(page: Page, from: string, link: Locator) {
    await page.goto(from);
    await page.addStyleTag({ content: "::view-transition-new(root) { animation-duration: 20s !important; }" });
    await link.click();
    await expect.poll(() => moved(page)).toContain("::view-transition-new(root)");
  }
  async function pointAt(page: Page, target: Locator) {
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }

  test("clicks a link", async ({ page }) => {
    const link = (name: string) => page.getByRole("navigation", { name: "Help and company" }).getByText(name);
    await fade(page, "/help", link("Shipping"));
    await pointAt(page, link("Privacy"));
    await page.mouse.down();
    await page.mouse.up();
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("focuses a text field", async ({ page }) => {
    await fade(page, "/help", page.getByRole("link", { name: "Sign in" }));
    const email = page.getByLabel("Email");
    await pointAt(page, email);
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.type("ada@example.com");
    await expect(email).toHaveValue("ada@example.com");
  });

  test("does nothing when it is released on something else", async ({ page }) => {
    await fade(page, "/help", page.getByRole("link", { name: "Shop all" }));
    const add = (name: string) => page.getByRole("button", { name: `Add ${name} to cart` });
    await pointAt(page, add("Lamp 0"));
    await page.mouse.down();
    await pointAt(page, add("Lamp 1"));
    await page.mouse.up();

    // Only what is added after it is in the cart.
    await add("Lamp 2").click();
    const inCart = () =>
      page.evaluate(() => {
        const { state } = JSON.parse(localStorage.getItem("ecom-cart-v2") ?? '{"state":{"lines":[]}}');
        return state.lines.map((line: { productId: string }) => line.productId);
      });
    await expect.poll(inCart).toContain("p-2");
    expect(await inCart()).toEqual(["p-2"]);
  });
});

test("with less movement nothing moves, and what is further down is there already", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const shelf = page.getByRole("region", { name: "New in the shop" });
  await expect(shelf.getByRole("link", { name: "Lamp 7" })).toBeAttached();
  await expect(shelf).not.toBeInViewport();
  await expect(shelf).toHaveCSS("opacity", "1");

  await shelf.getByRole("link", { name: "Lamp 7" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Lamp 7" })).toBeVisible();
  expect((await moved(page)).filter((name) => name.startsWith("::view-transition"))).toEqual([]);

  // A message leaves at once: 200 ms would be the slide that others see.
  await page.getByRole("button", { name: /^Add to cart/ }).click();
  await expect(page.getByRole("button", { name: "Close toast" })).toBeVisible();
  const left = await page.evaluate(async () => {
    document.querySelector<HTMLElement>("[aria-label='Close toast']")!.click();
    await new Promise(requestAnimationFrame);
    return document.getAnimations().map((a) => a.effect!.getTiming().duration);
  });
  expect(Math.max(0, ...left.map(Number))).toBeLessThan(1);
});
