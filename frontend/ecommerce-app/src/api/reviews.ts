import client from "@/api/client";
import type { Product } from "@/api/types";

export const REVIEW_TOPICS = { QUALITY: "Quality", LOOKS: "Looks", SIZE: "Size", VALUE: "Value" } as const;
export type ReviewTopic = keyof typeof REVIEW_TOPICS;

export interface ReviewRequest {
  authorName: string;
  rating: number;
  title: string;
  text: string;
  recommend: boolean;
  topics: ReviewTopic[];
}

export interface Review extends ReviewRequest {
  id: string;
  helpful: number;
  notHelpful: number;
  /** The vote of the signed-in user, if there is one. */
  myVote?: boolean | null;
  createdAt: string;
}

export interface ProductReviews {
  average?: number | null;
  count: number;
  recommendPercent?: number | null;
  /** Number of reviews with 1, 2, 3, 4 and 5 stars. */
  stars: number[];
  /** Number of reviews that match the filter. */
  matching: number;
  content: Review[];
  mine?: Review | null;
  /** Only for customers who received the product. */
  canReview: boolean;
}

export interface ReviewQuery {
  rating?: number;
  topic?: ReviewTopic;
  sort: string;
  size: number;
}

export interface ProductExtras {
  /** All colours and editions, this one included. Empty when there is only one. */
  variants: Product[];
  soldLast30Days: number;
}

export async function getProductExtras(productId: string): Promise<ProductExtras> {
  const { data } = await client.get<ProductExtras>(`/v1/products/${productId}/extras`);
  return data;
}

export async function getReviews(productId: string, params: ReviewQuery): Promise<ProductReviews> {
  const { data } = await client.get<ProductReviews>(`/v1/products/${productId}/reviews`, { params });
  return data;
}

export async function saveReview(productId: string, review: ReviewRequest): Promise<void> {
  await client.put(`/v1/products/${productId}/reviews/mine`, review);
}

export async function deleteReview(productId: string): Promise<void> {
  await client.delete(`/v1/products/${productId}/reviews/mine`);
}

export async function voteReview(reviewId: string, helpful: boolean): Promise<void> {
  await client.put(`/v1/products/reviews/${reviewId}/vote`, null, { params: { helpful } });
}

export async function reportReview(reviewId: string): Promise<void> {
  await client.put(`/v1/products/reviews/${reviewId}/report`);
}

// ---- Admin ----

export interface AdminReview {
  review: Review;
  productId: string;
  productName?: string;
  userId: string;
  /** Number of customers who reported it. */
  reports: number;
}

export async function listAllReviews(params: {
  reported?: boolean;
  userId?: string;
  size?: number;
}): Promise<{ total: number; content: AdminReview[] }> {
  const { data } = await client.get("/v1/products/admin/reviews", { params });
  return data;
}

export async function removeReview(reviewId: string): Promise<void> {
  await client.delete(`/v1/products/admin/reviews/${reviewId}`);
}

export async function clearReports(reviewId: string): Promise<void> {
  await client.delete(`/v1/products/admin/reviews/${reviewId}/reports`);
}
