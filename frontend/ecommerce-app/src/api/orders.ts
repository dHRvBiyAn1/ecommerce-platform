import client from "@/api/client";
import type { ApiResponse, CustomerTotals, DailyRevenue, Order, OrderRequest, PageResponse, OrderStatus, ProductSales, SellerOrder } from "@/api/types";

export async function createOrder(
  req: OrderRequest,
  idempotencyKey?: string,
): Promise<Order> {
  const { data } = await client.post<ApiResponse<Order>>("/v1/orders", req, {
    headers: idempotencyKey ? { "X-Idempotency-Key": idempotencyKey } : {},
  });
  return data.data;
}

export async function listMyOrders(page = 0, size = 20): Promise<PageResponse<Order>> {
  const { data } = await client.get<ApiResponse<PageResponse<Order>>>("/v1/orders", {
    params: { page, size },
  });
  return data.data;
}

/** Admin: orders of all customers or of one, latest first. */
export async function listAllOrders(size: number, userId?: string): Promise<PageResponse<Order>> {
  const { data } = await client.get<ApiResponse<PageResponse<Order>>>("/v1/orders/admin", { params: { size, userId } });
  return data.data;
}

/** Admin: orders with a return, those that wait for an answer first. */
export async function listReturns(size: number): Promise<PageResponse<Order>> {
  const { data } = await client.get<ApiResponse<PageResponse<Order>>>("/v1/orders/admin/returns", { params: { size } });
  return data.data;
}

/** Seller: orders with their own items, latest first. */
export async function listSellerOrders(size: number): Promise<PageResponse<SellerOrder>> {
  const { data } = await client.get<ApiResponse<PageResponse<SellerOrder>>>("/v1/orders/seller", { params: { size } });
  return data.data;
}

/** Admin: paid orders per day, oldest day first. */
export async function getRevenue(days: number): Promise<DailyRevenue[]> {
  const { data } = await client.get<ApiResponse<DailyRevenue[]>>("/v1/orders/admin/revenue", { params: { days } });
  return data.data;
}

/** Admin: what every customer ordered so far. */
export async function getCustomerTotals(): Promise<CustomerTotals[]> {
  const { data } = await client.get<ApiResponse<CustomerTotals[]>>("/v1/orders/admin/customers");
  return data.data;
}

/** Admin: orders in one status. */
export async function listOrdersByStatus(status: OrderStatus, page = 0, size = 20): Promise<PageResponse<Order>> {
  const { data } = await client.get<ApiResponse<PageResponse<Order>>>(`/v1/orders/admin/status/${status}`, {
    params: { page, size },
  });
  return data.data;
}

/** Admin: units sold per product in the last days. */
export async function getProductSales(days = 30): Promise<ProductSales[]> {
  const { data } = await client.get<ApiResponse<ProductSales[]>>("/v1/orders/admin/sales", { params: { days } });
  return data.data;
}

export async function getOrder(id: string): Promise<Order> {
  const { data } = await client.get<ApiResponse<Order>>(`/v1/orders/${id}`);
  return data.data;
}

/** Admin: the order of any customer. */
export async function getAnyOrder(id: string): Promise<Order> {
  const { data } = await client.get<ApiResponse<Order>>(`/v1/orders/admin/${id}`);
  return data.data;
}

/** Admin: cancels the order of any customer. */
export async function cancelAnyOrder(id: string): Promise<Order> {
  const { data } = await client.post<ApiResponse<Order>>(`/v1/orders/admin/${id}/cancel`);
  return data.data;
}

export async function cancelOrder(id: string): Promise<Order> {
  const { data } = await client.post<ApiResponse<Order>>(`/v1/orders/${id}/cancel`);
  return data.data;
}

export async function updateOrderStatus(
  id: string,
  status: OrderStatus,
  tracking?: { courier: string; trackingNumber: string },
): Promise<Order> {
  const { data } = await client.put<ApiResponse<Order>>(`/v1/orders/admin/${id}/status`, { status, ...tracking });
  return data.data;
}

export async function requestReturn(id: string, productId: string, reason: string): Promise<Order> {
  const { data } = await client.post<ApiResponse<Order>>(`/v1/orders/${id}/returns/${productId}`, { reason });
  return data.data;
}

/** Admin: accepting a return refunds it. The customer can read why it was refused. */
export async function answerReturn(
  id: string,
  productId: string,
  answer: { approved: boolean; reason?: string },
): Promise<Order> {
  const { data } = await client.put<ApiResponse<Order>>(`/v1/orders/admin/${id}/returns/${productId}`, answer);
  return data.data;
}
