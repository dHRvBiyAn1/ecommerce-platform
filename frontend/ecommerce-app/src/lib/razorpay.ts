export interface RazorpayResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayWindow {
  open(): void;
  on(event: "payment.failed", handler: (response: { error?: { description?: string } }) => void): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: object) => RazorpayWindow;
  }
}

function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error("The payment window could not be loaded"));
    };
    document.head.append(script);
  });
}

/** Opens Razorpay's window. Rejects when the customer closes it without paying. */
export async function payWithRazorpay(payment: {
  orderId?: string;
  amount: number;
  currency: string;
  description: string;
  prefill: { name?: string; email?: string; contact?: string };
}): Promise<RazorpayResult> {
  const key = import.meta.env.VITE_RAZORPAY_KEY_ID;
  if (!key || !payment.orderId) throw new Error("Payments are not available right now");
  await loadRazorpay();
  return new Promise((resolve, reject) => {
    let failure = "The payment was not finished";
    const razorpay = new window.Razorpay!({
      key,
      order_id: payment.orderId,
      amount: Math.round(payment.amount * 100),
      currency: payment.currency,
      name: "Étoile",
      description: payment.description,
      prefill: payment.prefill,
      timeout: 900, // seconds; unpaid orders are cancelled after 30 minutes
      handler: resolve,
      modal: { ondismiss: () => reject(new Error(failure)) },
    });
    // The window lets the customer try again, so this only matters when they close it.
    razorpay.on("payment.failed", ({ error }) => (failure = error?.description ?? failure));
    razorpay.open();
  });
}
