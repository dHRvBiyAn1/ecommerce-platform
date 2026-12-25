import { expect, type Page, test } from "@playwright/test";

const products = Array.from({ length: 8 }, (_, i) => ({
  id: `p-${i}`,
  sku: `SKU-${i}`,
  name: `Lamp ${i}`,
  description: "A lamp.",
  categoryId: "cat-home",
  price: 100,
  stockQuantity: 9,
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

      await page.goBack();
      await expect.poll(() => moved(page)).toContain(PHOTO);
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
    });
  });
}

test("a click while the pages fade is not lost", async ({ page }) => {
  await page.goto("/help");
  // Long enough for the test to press in the middle of the fade.
  await page.addStyleTag({ content: "::view-transition-new(root) { animation-duration: 20s !important; }" });
  const link = (name: string) => page.getByRole("navigation", { name: "Help and company" }).getByText(name);
  await link("Shipping").click();
  await expect.poll(() => moved(page)).toContain("::view-transition-new(root)");

  const privacy = (await link("Privacy").boundingBox())!;
  await page.mouse.click(privacy.x + 20, privacy.y + 10);
  await expect(page).toHaveURL(/\/privacy$/);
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
});
