import { screen, waitFor } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Product, UserProfile } from "@/api/types";
import { toast } from "@/components/toaster";
import { auth } from "@/stores/auth";
import { cart } from "@/stores/cart";
import { open, textPage } from "@/test/open";
import { server } from "@/test/server";
import { CheckoutPage } from "./checkout";

const routes = [
  { path: "checkout", component: CheckoutPage },
  textPage("order-success/:id", "order page"),
];
const payment = { id: "payment-1", status: "PENDING", transactionId: "order_rzp" };
const order = { id: "order-1", orderNumber: "ORD-1", totalAmount: 167, currency: "INR" };

const result = { razorpay_payment_id: "pay_1", razorpay_order_id: "order_rzp", razorpay_signature: "signed" };

interface Options {
  order_id: string;
  amount: number;
  handler: (response: typeof result) => void;
  modal: { ondismiss: () => void };
}
type Failed = (response: { error: { description: string } }) => void;

/** Stands in for the customer in Razorpay's window. */
const customer = vi.fn<(options: Options, fail: Failed) => void>();
const pays = ({ handler }: Options) => handler(result);
const closes = ({ modal }: Options) => modal.ondismiss();
let verified: unknown[];
let keys: (string | null)[];

beforeEach(async () => {
  vi.stubEnv("VITE_RAZORPAY_KEY_ID", "rzp_test_checkout");
  vi.stubGlobal(
    "Razorpay",
    class {
      private fail: Failed = () => {};
      constructor(private readonly options: Options) {}
      on(_event: string, handler: Failed) {
        this.fail = handler;
      }
      open() {
        customer(this.options, this.fail);
      }
    },
  );
  verified = [];
  vi.spyOn(toast, "error");
  await cart.add({ id: "product-1", sku: "LAMP", name: "Lamp", price: 100 } as Product);
  keys = [];
  server.use(
    http.post("*/api/v1/orders", ({ request }) => {
      keys.push(request.headers.get("X-Idempotency-Key"));
      return HttpResponse.json({ data: order });
    }),
    http.post("*/api/v1/payments", ({ request }) => {
      keys.push(request.headers.get("X-Idempotency-Key"));
      return HttpResponse.json({ data: { payment } });
    }),
    http.get("*/api/v1/payments/payment-1", () => HttpResponse.json({ data: payment })),
    http.post("*/api/v1/payments/payment-1/verify", async ({ request }) => {
      verified.push(await request.json());
      return HttpResponse.json({ data: { ...payment, status: "COMPLETED" } });
    }),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  customer.mockReset();
});

it("tries a failed payment again as the same order and payment", async () => {
  customer.mockImplementationOnce((options, fail) => {
    fail({ error: { description: "Card declined" } });
    closes(options);
  });
  customer.mockImplementationOnce(pays);
  await open("/checkout", routes);
  const placeOrder = screen.getByRole("button", { name: "Place order" });
  await waitFor(() => expect(placeOrder).toBeEnabled());

  await userEvent.click(placeOrder);
  expect(keys).toEqual([]);
  expect(screen.getByLabelText("Full name")).toBeInvalid();

  await userEvent.type(screen.getByLabelText("Full name"), "Ada Lovelace");
  await userEvent.type(screen.getByLabelText("Phone"), "1234567890");
  await userEvent.type(screen.getByLabelText("Street"), "1 Analytical Engine Way");
  await userEvent.type(screen.getByLabelText("City"), "London");
  await userEvent.type(screen.getByLabelText("State"), "London");
  await userEvent.type(screen.getByLabelText("ZIP / postal code"), "SW1A");
  await userEvent.click(placeOrder);
  await waitFor(() => expect(customer).toHaveBeenCalledOnce());
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Card declined"));
  expect(verified).toEqual([]);
  expect(cart.lines()).toHaveLength(1);

  await userEvent.click(await screen.findByRole("button", { name: "Place order" }));

  expect(await screen.findByText("order page")).toBeInTheDocument();
  expect(customer.mock.lastCall?.[0]).toMatchObject({ order_id: "order_rzp", amount: 16700, key: "rzp_test_checkout", timeout: 900 });
  expect(verified).toEqual([{ razorpayPaymentId: "pay_1", razorpayOrderId: "order_rzp", razorpaySignature: "signed" }]);
  expect(keys).toHaveLength(4);
  expect(new Set(keys).size).toBe(1);
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
});

it("starts a new order when the cart changed after a failed payment", async () => {
  const home = { fullName: "Ada", phone: "1234567890", street: "1 Way", city: "Pune", state: "MH", zipCode: "411001", country: "IN" };
  auth.setUser({ displayName: "Ada", shippingAddress: home } as UserProfile);
  customer.mockImplementation(closes);
  await open("/checkout", routes);
  const placeOrder = screen.getByRole("button", { name: "Place order" });
  await waitFor(() => expect(placeOrder).toBeEnabled());
  await userEvent.click(placeOrder);
  await waitFor(() => expect(customer).toHaveBeenCalledOnce());

  await cart.add({ id: "product-2", sku: "VASE", name: "Vase", price: 50 } as Product);
  await userEvent.click(await screen.findByRole("button", { name: "Place order" }));

  await waitFor(() => expect(keys).toHaveLength(4));
  expect(keys[2]).not.toBe(keys[0]);
});

it("starts a new order when the old one was cancelled because nobody paid it", async () => {
  const home = { fullName: "Ada", phone: "1234567890", street: "1 Way", city: "Pune", state: "MH", zipCode: "411001", country: "IN" };
  auth.setUser({ displayName: "Ada", shippingAddress: home } as UserProfile);
  customer.mockImplementation(pays);
  server.use(
    http.post("*/api/v1/orders", ({ request }) => {
      keys.push(request.headers.get("X-Idempotency-Key"));
      return HttpResponse.json({ data: keys.length === 1 ? { ...order, status: "CANCELLED" } : { ...order, id: "order-2" } });
    }),
    http.post("*/api/v1/payments", async ({ request }) => {
      keys.push(request.headers.get("X-Idempotency-Key"));
      expect(await request.json()).toMatchObject({ orderId: "order-2" });
      return HttpResponse.json({ data: { payment: { ...payment, transactionId: "order_new" } } });
    }),
  );
  await open("/checkout", routes);
  const placeOrder = screen.getByRole("button", { name: "Place order" });
  await waitFor(() => expect(placeOrder).toBeEnabled());

  await userEvent.click(placeOrder);

  await screen.findByText("order page");
  expect(keys).toEqual([keys[0], keys[1], keys[1]]);
  expect(keys[1]).not.toBe(keys[0]);
  expect(customer.mock.lastCall?.[0]).toMatchObject({ order_id: "order_new" });
});

it("does not ask for money again when the first payment went through after all", async () => {
  const home = { fullName: "Ada", phone: "1234567890", street: "1 Way", city: "Pune", state: "MH", zipCode: "411001", country: "IN" };
  auth.setUser({ displayName: "Ada", shippingAddress: home } as UserProfile);
  customer.mockImplementation(closes);
  await open("/checkout", routes);
  await userEvent.click(screen.getByRole("button", { name: "Place order" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("The payment was not finished"));
  server.use(
    http.get("*/api/v1/payments/payment-1", () => HttpResponse.json({ data: { ...payment, status: "COMPLETED" } })),
  );

  await userEvent.click(await screen.findByRole("button", { name: "Place order" }));

  expect(await screen.findByText("order page")).toBeInTheDocument();
  expect(customer).toHaveBeenCalledOnce();
});

it("opens the order page when the paid result could not be checked yet", async () => {
  const home = { fullName: "Ada", phone: "1234567890", street: "1 Way", city: "Pune", state: "MH", zipCode: "411001", country: "IN" };
  auth.setUser({ displayName: "Ada", shippingAddress: home } as UserProfile);
  customer.mockImplementation(pays);
  server.use(
    http.post("*/api/v1/payments/payment-1/verify", () =>
      HttpResponse.json({ message: "The payment signature is not valid" }, { status: 400 }),
    ),
  );
  await open("/checkout", routes);

  await userEvent.click(screen.getByRole("button", { name: "Place order" }));

  expect(await screen.findByText("order page")).toBeInTheDocument();
  expect(toast.error).toHaveBeenCalledOnce();
});

it("follows up a payment from before a reload instead of paying again", async () => {
  cart.setPendingAttempt({ idempotencyKey: "attempt-1", orderId: "order-1", paymentId: "payment-1" });

  await open("/checkout", routes);

  expect(await screen.findByText("order page")).toBeInTheDocument();
  expect(keys).toEqual([]);
});

it("fills in the saved address and bills the saved billing address", async () => {
  const home = { fullName: "Ada", phone: "1234567890", street: "1 Way", city: "Pune", state: "MH", zipCode: "411001", country: "IN" };
  const office = { ...home, street: "2 Office Road" };
  auth.setUser({ displayName: "Ada", shippingAddress: home, billingAddress: office } as UserProfile);
  let sent: unknown;
  server.use(
    http.post("*/api/v1/orders", async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ data: order });
    }),
  );
  customer.mockImplementation(closes);
  await open("/checkout", routes);
  const placeOrder = screen.getByRole("button", { name: "Place order" });
  await waitFor(() => expect(placeOrder).toBeEnabled());

  await userEvent.click(placeOrder);

  await waitFor(() => expect(sent).toMatchObject({ shippingAddress: home, billingAddress: office }));
});
