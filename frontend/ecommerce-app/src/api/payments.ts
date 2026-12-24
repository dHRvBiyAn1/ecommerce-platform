import client from "@/api/client";
import type { ApiResponse, Payment, PaymentInitiationResponse } from "@/api/types";
import type { RazorpayResult } from "@/lib/razorpay";

export interface PaymentRequest {
  orderId: string;
  orderNumber?: string;
  paymentMethod: string;
  amount: number;
  currency: string;
  description?: string;
}

export async function createPayment(
  req: PaymentRequest,
  idempotencyKey?: string,
): Promise<PaymentInitiationResponse> {
  const { data } = await client.post<ApiResponse<PaymentInitiationResponse>>("/v1/payments", req, {
    headers: idempotencyKey ? { "X-Idempotency-Key": idempotencyKey } : {},
  });
  return data.data;
}

export async function processPayment(id: string): Promise<Payment> {
  const { data } = await client.post<ApiResponse<Payment>>(`/v1/payments/${id}/process`);
  return data.data;
}

export async function getPayment(id: string): Promise<Payment> {
  const { data } = await client.get<ApiResponse<Payment>>(`/v1/payments/${id}`);
  return data.data;
}

/** Sends what the Razorpay window returned, so the server can check the signature. */
export async function verifyPayment(id: string, result: RazorpayResult): Promise<Payment> {
  const { data } = await client.post<ApiResponse<Payment>>(`/v1/payments/${id}/verify`, {
    razorpayPaymentId: result.razorpay_payment_id,
    razorpayOrderId: result.razorpay_order_id,
    razorpaySignature: result.razorpay_signature,
  });
  return data.data;
}

export async function listMyPayments(): Promise<Payment[]> {
  const { data } = await client.get<ApiResponse<Payment[]>>("/v1/payments");
  return data.data;
}

export async function getPaymentByOrder(orderId: string): Promise<Payment> {
  const { data } = await client.get<ApiResponse<Payment>>(`/v1/payments/order/${orderId}`);
  return data.data;
}
