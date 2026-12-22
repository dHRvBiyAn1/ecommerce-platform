import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { createPayment, getPayment, getPaymentByOrder, listMyPayments, processPayment } from "@/api/payments";
import { server } from "@/test/server";

const payment = { id: "payment-1", orderId: "order-1", status: "PENDING", amount: 100, currency: "INR" };

it("sends the idempotency key and returns the payment secret", async () => {
  let key: string | null = null;
  server.use(
    http.post("*/api/v1/payments", ({ request }) => {
      key = request.headers.get("X-Idempotency-Key");
      return HttpResponse.json({ data: { payment, clientSecret: "secret" } });
    }),
  );

  const result = await createPayment(
    { orderId: "order-1", paymentMethod: "card", amount: 100, currency: "INR" },
    "attempt-1",
  );

  expect(key).toBe("attempt-1");
  expect(result.clientSecret).toBe("secret");
});

it("unpacks the payment from every other answer", async () => {
  server.use(
    http.get("*/api/v1/payments/payment-1", () => HttpResponse.json({ data: payment })),
    http.post("*/api/v1/payments/payment-1/process", () => HttpResponse.json({ data: payment })),
    http.get("*/api/v1/payments", () => HttpResponse.json({ data: [payment] })),
    http.get("*/api/v1/payments/order/order-1", () => HttpResponse.json({ data: payment })),
  );

  await expect(getPayment("payment-1")).resolves.toEqual(payment);
  await expect(processPayment("payment-1")).resolves.toEqual(payment);
  await expect(listMyPayments()).resolves.toEqual([payment]);
  await expect(getPaymentByOrder("order-1")).resolves.toEqual(payment);
});
