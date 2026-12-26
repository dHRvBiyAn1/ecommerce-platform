import client from "@/api/client";
import type { ApiResponse } from "@/api/types";

export interface Payout {
  id: string;
  sellerId: string;
  amount: number;
  /** What the shop kept of these items. */
  commission: number;
  items: number;
  reference: string;
  paidAt: string;
}

export interface SellerBalance {
  sellerId: string;
  waiting: number;
  payable: number;
  paid: number;
}

export interface PayoutOverview {
  /** The balances are from this time. A payout sends it back. */
  until: string;
  sellers: SellerBalance[];
  payouts: Payout[];
}

export interface PayoutRequest {
  sellerId: string;
  until: string;
  amount: number;
  reference: string;
}

export type SellerEarnings = Omit<SellerBalance, "sellerId"> & { payouts: Payout[] };

/** Admin: what each seller gets, and the latest payouts. */
export async function getPayouts(): Promise<PayoutOverview> {
  const { data } = await client.get<ApiResponse<PayoutOverview>>("/v1/orders/admin/payouts");
  return data.data;
}

/** Admin: records money that was already sent. It sends none. */
export async function recordPayout(request: PayoutRequest): Promise<Payout> {
  const { data } = await client.post<ApiResponse<Payout>>("/v1/orders/admin/payouts", request);
  return data.data;
}

/** Seller: the caller's own money. */
export async function getMyPayouts(): Promise<SellerEarnings> {
  const { data } = await client.get<ApiResponse<SellerEarnings>>("/v1/orders/seller/payouts");
  return data.data;
}
