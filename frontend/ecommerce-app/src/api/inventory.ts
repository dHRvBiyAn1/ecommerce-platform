import client from "@/api/client";
import type { InventoryItem, SpringPage } from "@/api/types";
import { auth } from "@/stores/auth";

/** Admins manage all stock, sellers that of their own products. */
const path = () => `/v1/inventory/${auth.isAdmin() ? "admin" : "seller"}`;

export interface InventoryRequest {
  productId: string;
  sku: string;
  quantity: number;
  lowStockThreshold: number;
  location?: string;
}

export async function listInventory(page = 0, size = 20): Promise<SpringPage<InventoryItem>> {
  const { data } = await client.get<SpringPage<InventoryItem>>(path(), {
    params: { page, size },
  });
  return data;
}

export async function getInventory(productId: string): Promise<InventoryItem> {
  const { data } = await client.get<InventoryItem>(`${path()}/${productId}`);
  return data;
}

export async function getLowStock(): Promise<InventoryItem[]> {
  const { data } = await client.get<InventoryItem[]>(`${path()}/low-stock`);
  return data;
}

export async function createInventory(req: InventoryRequest): Promise<InventoryItem> {
  const { data } = await client.post<InventoryItem>("/v1/inventory", req);
  return data;
}

export async function updateInventory(id: string, req: InventoryRequest): Promise<InventoryItem> {
  const { data } = await client.put<InventoryItem>(`${path()}/${id}`, req);
  return data;
}

export async function addStock(productId: string, quantity: number): Promise<InventoryItem> {
  const { data } = await client.post<InventoryItem>(
    `${path()}/${productId}/add-stock`,
    null,
    { params: { quantity } },
  );
  return data;
}
