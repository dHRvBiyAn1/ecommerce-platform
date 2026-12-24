import { expect, test } from "@playwright/test";

test("pays again with the same checkout attempt after the window was closed", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.route("https://fonts.googleapis.com/**", (route) => route.fulfill({ contentType: "text/css", body: "" }));
  await page.route("https://checkout.razorpay.com/**", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `
      var opened = 0;
      window.Razorpay = function (options) {
        this.on = function () {};
        this.open = function () {
          opened += 1;
          if (opened === 1) return options.modal.ondismiss();
          options.handler({ razorpay_payment_id: "pay_1", razorpay_order_id: options.order_id, razorpay_signature: "signed" });
        };
      };
    `,
  }));
  await page.addInitScript(() => {
    localStorage.setItem("ecom-auth", JSON.stringify({
      state: {
        accessToken: "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c2VyLTEifQ.signature",
        user: { id: "user-1", email: "customer@example.com", displayName: "Ada Lovelace" },
      },
      version: 0,
    }));
    localStorage.setItem("ecom-cart-v2", JSON.stringify({
      state: {
        lines: [{ productId: "product-1", sku: "LAMP", name: "Lamp", price: 100, quantity: 1 }],
        pendingAttempt: null,
      },
      version: 0,
    }));
  });

  await page.goto("/checkout");
  await expect(page.getByText("Cash on delivery")).toHaveCount(0);
  await page.getByLabel("Phone").fill("1234567890");
  await page.getByLabel("Street").fill("1 Analytical Engine Way");
  await page.getByLabel("City").fill("London");
  await page.getByLabel("State").fill("London");
  await page.getByLabel("ZIP / Postal code").fill("SW1A");

  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByText("The payment was not finished")).toBeVisible();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page).toHaveURL(/\/order-success\/order-1$/);

  const response = await page.request.get("http://127.0.0.1:4178/_e2e/requests");
  const requests = await response.json();
  expect(requests.orderKeys).toHaveLength(2);
  expect(requests.paymentKeys).toHaveLength(2);
  expect(new Set([...requests.orderKeys, ...requests.paymentKeys]).size).toBe(1);
  expect(requests.orderKeys[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(consoleErrors).toEqual([]);
});
