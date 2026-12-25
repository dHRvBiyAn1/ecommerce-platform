package com.project.order.service;

import com.project.order.generated.model.CustomerTotals;
import com.project.order.generated.model.DailyRevenue;
import com.project.order.generated.model.OrderRequest;
import com.project.order.generated.model.OrderResponse;
import com.project.order.generated.model.OrderStatusUpdateRequest;
import com.project.order.generated.model.ProductSales;
import com.project.order.generated.model.SellerOrder;
import com.project.order.model.OrderStatus;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface OrderService {

  OrderResponse createOrder(
      OrderRequest request, UUID userId, String userEmail, String idempotencyKey);

  OrderResponse getOrder(String orderId);

  OrderResponse getOrderByNumber(String orderNumber);

  Page<OrderResponse> getUserOrders(UUID userId, Pageable pageable);

  Page<OrderResponse> getAllOrders(Pageable pageable);

  Page<OrderResponse> getOrdersByStatus(OrderStatus status, Pageable pageable);

  /** Orders with a return, those that wait for an answer first. */
  Page<OrderResponse> getReturns(Pageable pageable);

  /** Paid orders with items of this seller, and only these items. No address once cancelled. */
  Page<SellerOrder> getSellerOrders(UUID sellerId, Pageable pageable);

  /** Units sold per product in the last days, today included. */
  List<ProductSales> getProductSales(int days);

  /** One entry per day, oldest first; days without a paid order are 0. */
  List<DailyRevenue> getRevenue(int days);

  List<CustomerTotals> getCustomerTotals();

  OrderResponse updateOrderStatus(String orderId, OrderStatusUpdateRequest request);

  OrderResponse cancelOrder(String orderId, UUID userId, boolean isAdmin);

  /** The customer asks to return one product of a delivered order. */
  OrderResponse requestReturn(String orderId, String productId, UUID userId, String reason);

  /** An administrator accepts a return, which refunds it, or refuses it with a reason. */
  OrderResponse answerReturn(String orderId, String productId, boolean approved, String reason);

  /** Called by the payment-events consumer when payment status changes. */
  void onPaymentResult(
      String orderId, String paymentId, com.project.order.model.PaymentStatus paymentStatus);
}
