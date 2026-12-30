import client from "@/api/client";
import type {
  Category,
  Product,
  ProductFacets,
  ProductRequest,
  SpringPage,
} from "@/api/types";
import { auth } from "@/stores/auth";

/** Admins manage all products, sellers their own. */
const area = () => (auth.isAdmin() ? "admin" : "seller");

export interface ProductQuery {
  page?: number;
  size?: number;
  sort?: string;
}

export async function listProducts(q: ProductQuery = {}): Promise<SpringPage<Product>> {
  const { data } = await client.get<SpringPage<Product>>("/v1/products", {
    params: { page: q.page ?? 0, size: q.size ?? 20, sort: q.sort },
  });
  return data;
}

export interface ProductFilter {
  keyword?: string;
  category?: string[];
  brand?: string[];
  feature?: string[];
  colour?: string[];
  material?: string[];
  minPrice?: string;
  maxPrice?: string;
  minRating?: string;
  inStock?: string;
  onSale?: string;
  shipsFast?: string;
}

/** Repeats the name of a list (brand=A&brand=B), as Spring expects it. */
const paramsSerializer = { indexes: null };

export async function browseProducts(params: ProductFilter & ProductQuery): Promise<SpringPage<Product>> {
  const { data } = await client.get<SpringPage<Product>>("/v1/products/browse", { params, paramsSerializer });
  return data;
}

export async function getProductFacets(params: ProductFilter): Promise<ProductFacets> {
  const { data } = await client.get<ProductFacets>("/v1/products/facets", { params, paramsSerializer });
  return data;
}

/** At most six products for what the shopper typed so far. */
export async function suggestProducts(keyword: string): Promise<Product[]> {
  const { data } = await client.get<Product[]>("/v1/products/suggestions", { params: { keyword } });
  return data;
}

export async function getWishlist(): Promise<Product[]> {
  const { data } = await client.get<Product[]>("/v1/products/wishlist");
  return data;
}

export async function addToWishlist(id: string): Promise<void> {
  await client.put(`/v1/products/wishlist/${id}`);
}

export async function removeFromWishlist(id: string): Promise<void> {
  await client.delete(`/v1/products/wishlist/${id}`);
}

export async function productsBySeller(
  sellerId: string,
  q: ProductQuery = {},
): Promise<SpringPage<Product>> {
  const { data } = await client.get<SpringPage<Product>>(
    `/v1/products/admin/sellers/${sellerId}`,
    { params: { page: q.page ?? 0, size: q.size ?? 20 } },
  );
  return data;
}

export async function myProducts(q: ProductQuery = {}): Promise<SpringPage<Product>> {
  const { data } = await client.get<SpringPage<Product>>("/v1/products/seller", {
    params: { page: q.page ?? 0, size: q.size ?? 20 },
  });
  return data;
}

export async function getProduct(id: string): Promise<Product> {
  const { data } = await client.get<Product>(`/v1/products/${id}`);
  return data;
}

export async function createProduct(req: ProductRequest): Promise<Product> {
  const { data } = await client.post<Product>(`/v1/products/${area()}`, req);
  return data;
}

export async function updateProduct(id: string, req: ProductRequest): Promise<Product> {
  const { data } = await client.put<Product>(`/v1/products/${area()}/${id}`, req);
  return data;
}

export async function setProductActive(id: string, active: boolean): Promise<Product> {
  const { data } = await client.put<Product>(
    `/v1/products/${area()}/${id}/active`,
    null,
    { params: { active } },
  );
  return data;
}

/** Stores a photo and returns its address. `data` is the file in base64. */
export async function uploadImage(data: string): Promise<string> {
  const response = await client.post<{ url: string }>("/v1/products/images", { data });
  return response.data.url;
}

/** Admin: the products a customer saved. */
export async function getWishlistOf(userId: string): Promise<Product[]> {
  const { data } = await client.get<Product[]>(`/v1/products/admin/wishlists/${userId}`);
  return data;
}

// ---- Admin moderation ----

export async function approveProduct(id: string): Promise<Product> {
  const { data } = await client.put<Product>(`/v1/products/${id}/approve`);
  return data;
}

export async function rejectProduct(id: string, reason: string): Promise<Product> {
  const { data } = await client.put<Product>(
    `/v1/products/${id}/reject`,
    null,
    { params: { reason } },
  );
  return data;
}

/** Admin: list products by approvalStatus (PENDING / APPROVED / REJECTED). */
export async function listByApprovalStatus(
  status: "PENDING" | "APPROVED" | "REJECTED",
  q: ProductQuery = {},
): Promise<SpringPage<Product>> {
  const { data } = await client.get<SpringPage<Product>>(
    "/v1/products/admin/by-status",
    { params: { status, page: q.page ?? 0, size: q.size ?? 50 } },
  );
  return data;
}

// ---- Categories ----

export async function listCategories(): Promise<Category[]> {
  const { data } = await client.get<Category[]>("/v1/categories");
  return data;
}

export async function getCategory(id: string): Promise<Category> {
  const { data } = await client.get<Category>(`/v1/categories/${id}`);
  return data;
}
