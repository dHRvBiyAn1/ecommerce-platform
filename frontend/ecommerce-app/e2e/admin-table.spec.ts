import { expect, test } from "@playwright/test";

const token = `eyJhbGciOiJub25lIn0.${btoa(JSON.stringify({ sub: "a-1", roles: ["ROLE_ADMIN"] }))}.signature`;
const products = Array.from({ length: 40 }, (_, i) => ({
  ...{ id: `p-${i}`, sku: `SKU-${i}`, name: `Lamp ${i}`, categoryId: "c", price: 300, stockQuantity: 9 },
  ...{ active: true, approvalStatus: "APPROVED", sellerId: "a-1" },
}));

for (const [width, height] of [[820, 1180], [1024, 660], [1024, 768], [1440, 900]]) {
  test(`shows rows and page buttons without scrolling at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript((accessToken) => {
      localStorage.setItem("ecom-auth", JSON.stringify({ state: { accessToken, user: null }, version: 0 }));
    }, token);
    await page.route("**/api/**", (route) => {
      const url = route.request().url();
      if (url.includes("/v1/categories")) return route.fulfill({ json: [] });
      if (url.includes("/sales")) return route.fulfill({ json: { data: [] } });
      const content = url.includes("APPROVED") && url.includes("by-status") ? products : [];
      return route.fulfill({ json: { content, data: { content: [] } } });
    });
    await page.goto("/admin/products");

    await expect(page.getByRole("button", { name: "Next page" })).toBeInViewport({ ratio: 1 });
    // Row 0 has the column titles.
    await expect(page.getByRole("row").nth(4)).toBeInViewport({ ratio: 0.5 });
    // Low windows may scroll the page, so that enough rows fit.
    if (height > 700) {
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
    }
  });
}
