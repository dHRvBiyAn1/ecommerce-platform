/**
 * Shape contracts for the API. Mirror the Spring DTOs so changes there require
 * an obvious change here. Keep this in lockstep with services/common.
 */

export interface ApiResponse<T> {
  status: number;
  message: string;
  data: T;
  traceId?: string;
  timestamp?: string;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  first: boolean;
  last: boolean;
}

// Spring's native Page<T> when ApiResponse isn't used (product/inventory return raw Page).
export interface SpringPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

export interface ErrorResponse {
  status: number;
  error: string;
  message: string;
  path?: string;
  code?: string;
  fieldErrors?: Record<string, string>;
  traceId?: string;
  timestamp?: string;
}

// ---- Auth ----

export interface TokenResponse {
  accessToken: string;
  tokenType: string;
}

/** Two-step login of the signed-in user. */
export interface TwoStepStatus {
  /** The server can do it. */
  available: boolean;
  enabled: boolean;
  backupCodesLeft: number;
}

export interface TwoStepSetup {
  secret: string;
  link: string;
  qrCode: string;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string | null;
  imageUrl: string | null;
  phone?: string | null;
  active: boolean;
  createdAt?: string;
  roles: string[];
  permissions: string[];
  shippingAddress?: Address | null;
  billingAddress?: Address | null;
  /**
   * True iff the user has a LOCAL credential. False for OAuth2-only users
   * (e.g. Google) — the frontend uses this to hide the change-password card
   * since they have no password to change.
   */
  hasPassword?: boolean;
}

export interface RegistrationRequest {
  email: string;
  password: string;
  displayName: string;
  phone: string;
}

/** One device where somebody is signed in. */
export interface LoginSession {
  id: string;
  userAgent?: string;
  lastUsedAt: string;
  /** This is the browser that asks. */
  current: boolean;
}

// ---- Product ----

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  categoryId: string;
  price: number;
  /** Only for the seller and for admins. */
  costPrice?: number | null;
  stockQuantity: number;
  imageUrls: string[] | null;
  sellerId: string;
  active: boolean;
  /** Marketplace moderation status. New seller products default to PENDING. */
  approvalStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  rejectionReason?: string | null;
  attributes?: ProductAttributes | null;
  ratingAverage?: number | null;
  ratingCount?: number;
  createdAt?: string | null;
}

/** Details the shop can show and filter by. All of them are optional. */
export interface ProductAttributes {
  brand?: string;
  colours?: string[];
  material?: string;
  features?: string[];
  tags?: string[];
  /** The price before a reduction. */
  compareAtPrice?: number;
  /** Ships within two days. */
  shipsFast?: boolean;
  /** Products of a seller with the same family are colours and editions of each other. */
  family?: string;
  edition?: string;
  /** In grams. */
  weight?: number;
  /** Customs number for sales abroad. */
  hsCode?: string;
}

export interface FacetCount {
  value: string;
  count: number;
}

/** How many products are behind each filter choice. */
export interface ProductFacets {
  categories: FacetCount[];
  brands: FacetCount[];
  features: FacetCount[];
  colours: FacetCount[];
  materials: FacetCount[];
  lowestPrice?: number;
  highestPrice?: number;
  /** The corrected keyword, when the typed one had a typing mistake. */
  searchedFor?: string | null;
}

export interface Category {
  id: string;
  name: string;
  description?: string;
  parentCategoryId?: string;
  imageUrl?: string | null;
}

export interface ProductRequest {
  sku: string;
  name: string;
  description: string;
  categoryId: string;
  price: number;
  costPrice?: number;
  stockQuantity: number;
  imageUrls?: string[] | null;
  sellerId?: string;
  attributes?: ProductAttributes;
}

/** Paid units of a product. `daily` goes from the oldest day to today. */
export interface ProductSales {
  productId: string;
  sold: number;
  daily: number[];
}

/** Paid orders of one day. */
export interface DailyRevenue {
  day: string;
  orders: number;
  revenue: number;
}

/** The paid orders of one customer. */
export interface CustomerTotals {
  userId: string;
  orders: number;
  spent: number;
  lastOrderAt: string;
}

// ---- Inventory ----

export interface InventoryItem {
  id: string;
  productId: string;
  sku: string;
  quantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  lowStockThreshold: number;
  location?: string;
  lastRestockedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

// ---- Order ----

export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PROCESSING"
  | "SHIPPED"
  | "DELIVERED"
  | "CANCELLED"
  | "REFUNDED";

export type PaymentStatus =
  | "PENDING"
  | "COMPLETED"
  | "FAILED"
  | "REFUNDED"
  | "PARTIALLY_REFUNDED";

export interface OrderItem {
  productId: string;
  sku?: string;
  productName?: string;
  imageUrl?: string | null;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  totalPrice: number;
  returnStatus?: "REQUESTED" | "APPROVED" | "REJECTED" | null;
  returnReason?: string | null;
  returnAnswer?: string | null;
  refundAmount?: number | null;
}

export interface Address {
  fullName?: string | null;
  phone?: string | null;
  street?: string | null;
  city?: string | null;
  state?: string | null;
  zipCode?: string | null;
  country?: string | null;
}

export interface Order {
  id: string;
  orderNumber: string;
  invoiceNumber?: string | null;
  userId: string;
  userEmail: string;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  taxAmount: number;
  shippingCost: number;
  discountAmount: number;
  totalAmount: number;
  currency: string;
  shippingAddress?: Address;
  billingAddress?: Address;
  paymentId?: string;
  paymentMethod?: string;
  paymentStatus?: PaymentStatus;
  couponCode?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
  shippedAt?: string;
  deliveredAt?: string;
  cancelledAt?: string;
  courier?: string | null;
  trackingNumber?: string | null;
}

/** What a seller sees of an order: only their own items. */
export type SellerOrder = Pick<
  Order,
  "id" | "orderNumber" | "status" | "items" | "currency" | "shippingAddress" | "createdAt" | "shippedAt" | "deliveredAt"
>;

export interface OrderRequest {
  items: { productId: string; quantity: number }[];
  couponCode?: string;
  shippingAddress?: Address;
  billingAddress?: Address;
  paymentMethod: string;
  notes?: string;
}

// ---- Payment ----

export interface Payment {
  id: string;
  paymentReference: string;
  orderId: string;
  orderNumber?: string;
  userId: string;
  userEmail: string;
  status: PaymentStatus;
  paymentMethod: string;
  amount: number;
  currency: string;
  transactionId?: string;
  gatewayResponse?: string;
  failureReason?: string;
  retryCount?: number;
  description?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface PaymentInitiationResponse {
  payment: Payment;
}

// ---- Notification ----

export type NotificationStatus = "PENDING" | "SENT" | "FAILED" | "READ";

export interface Notification {
  id: string;
  userId: string;
  recipient: string;
  channel: string;
  category: string;
  subject: string;
  body: string;
  status: NotificationStatus;
  failureReason?: string;
  retryCount?: number;
  createdAt: string;
  sentAt?: string;
  readAt?: string;
  sourceEventId?: string;
}

// ---- Cart ----

export interface CartItem {
  productId: string;
  sku: string;
  productName: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
}

export interface Cart {
  id: string;
  userId: string;
  items: CartItem[];
  currency: string;
  appliedCouponCode?: string | null;
  appliedDiscountAmount?: number;
  subtotal: number;
  total: number;
  itemCount: number;
  updatedAt: string;
}

export interface AddCartItemRequest {
  productId: string;
  sku: string;
  productName: string;
  imageUrl?: string | null;
  unitPrice: number;
  quantity: number;
  currency?: string;
}

export interface UpdateQuantityRequest {
  quantity: number;
}

export interface ApplyCouponRequest {
  code: string;
}
