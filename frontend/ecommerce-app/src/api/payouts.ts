import client from "@/api/client";
import type { ApiResponse } from "@/api/types";

export interface Payout {
  id: string;
  sellerId: string;
  amount: number;
  /** What the shop kept of these items. */
  commission: number;
  items: number;
  startedAt: string;
  /** Empty while the payout is open. */
  reference?: string;
  paidAt?: string;
}

export interface SellerBalance {
  sellerId: string;
  waiting: number;
  payable: number;
  paid: number;
}

export interface PayoutOverview {
  sellers: SellerBalance[];
  /** Started, but not sent or not saved yet. */
  open: Payout[];
  payouts: Payout[];
}

export type SellerEarnings = Omit<SellerBalance, "sellerId"> & { payouts: Payout[] };

/** Admin: what each seller gets, and the latest payouts. */
export async function getPayouts(): Promise<PayoutOverview> {
  const { data } = await client.get<ApiResponse<PayoutOverview>>("/v1/orders/admin/payouts");
  return data.data;
}

/** Admin: reserves everything that is payable to a seller now. It sends no money. */
export async function startPayout(sellerId: string): Promise<Payout> {
  const { data } = await client.post<ApiResponse<Payout>>("/v1/orders/admin/payouts", { sellerId });
  return data.data;
}

/** Admin: the money was sent. */
export async function finishPayout(id: string, reference: string): Promise<Payout> {
  const { data } = await client.put<ApiResponse<Payout>>(`/v1/orders/admin/payouts/${id}`, { reference });
  return data.data;
}

/** Admin: the money was not sent. */
export async function cancelPayout(id: string): Promise<void> {
  await client.delete(`/v1/orders/admin/payouts/${id}`);
}

/** Seller: the caller's own money. */
export async function getMyPayouts(): Promise<SellerEarnings> {
  const { data } = await client.get<ApiResponse<SellerEarnings>>("/v1/orders/seller/payouts");
  return data.data;
}
