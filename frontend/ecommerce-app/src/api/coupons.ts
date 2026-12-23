import client from "@/api/client";
import type { SpringPage } from "@/api/types";

export interface CouponRequest {
  code: string;
  description?: string | null;
  discountType: "PERCENT" | "FIXED";
  discountValue: number;
  maxDiscountAmount?: number | null;
  minOrderAmount?: number | null;
  currency?: string | null;
  validFrom: string;
  validUntil: string;
  usageLimit?: number | null;
  perUserLimit?: number | null;
  active: boolean;
}

export interface Coupon extends CouponRequest {
  id: string;
  usageCount: number;
  reservedCount: number;
}

export async function listCoupons(): Promise<Coupon[]> {
  const { data } = await client.get<SpringPage<Coupon>>("/v1/coupons", { params: { size: 200 } });
  return data.content;
}

export async function saveCoupon(coupon: CouponRequest, id?: string): Promise<Coupon> {
  const { data } = await (id
    ? client.put<Coupon>(`/v1/coupons/${id}`, coupon)
    : client.post<Coupon>("/v1/coupons", coupon));
  return data;
}

export async function deleteCoupon(id: string): Promise<void> {
  await client.delete(`/v1/coupons/${id}`);
}
