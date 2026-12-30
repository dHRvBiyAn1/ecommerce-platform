package com.project.order.service.impl;

import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.common.event.OrderEvent;
import com.project.common.exception.ForbiddenOperationException;
import com.project.common.exception.ResourceNotFoundException;
import com.project.order.application.mapper.OrderMapper;
import com.project.order.application.validator.OrderRequestValidator;
import com.project.order.client.CouponClient;
import com.project.order.client.InventoryClient;
import com.project.order.client.ProductClient;
import com.project.order.constant.OrderPricing;
import com.project.order.exception.OrderValidationException;
import com.project.order.generated.integration.coupon.model.CouponReservationRequest;
import com.project.order.generated.integration.coupon.model.CouponTransitionRequest;
import com.project.order.generated.integration.coupon.model.ValidateCouponRequest;
import com.project.order.generated.integration.coupon.model.ValidateCouponResponse;
import com.project.order.generated.integration.inventory.model.StockReservationRequest;
import com.project.order.generated.integration.product.model.ProductResponse;
import com.project.order.generated.model.BillingAddressRequest;
import com.project.order.generated.model.CustomerTotals;
import com.project.order.generated.model.DailyRevenue;
import com.project.order.generated.model.OrderItemRequest;
import com.project.order.generated.model.OrderRequest;
import com.project.order.generated.model.OrderResponse;
import com.project.order.generated.model.OrderStatusUpdateRequest;
import com.project.order.generated.model.ProductSales;
import com.project.order.generated.model.SellerOrder;
import com.project.order.generated.model.ShippingAddressRequest;
import com.project.order.model.*;
import com.project.order.repository.OrderRepository;
import com.project.order.service.OrderService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Predicate;
import java.util.function.UnaryOperator;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Slf4j
@Service
@RequiredArgsConstructor
public class OrderServiceImpl implements OrderService {

  private static final int MAX_OPTIMISTIC_ATTEMPTS = 3;
  private static final Duration OPERATION_LEASE = Duration.ofSeconds(30);
  private static final Duration PAYMENT_WINDOW = Duration.ofMinutes(30);
  private static final Duration RETURN_WINDOW = Duration.ofDays(7);

  private final OrderRepository orderRepository;
  private final ProductClient productClient;
  private final InventoryClient inventoryClient;
  private final CouponClient couponClient;
  private final OrderMapper orderMapper;
  private final OrderRequestValidator orderRequestValidator;
  private final ObjectMapper objectMapper;
  private final ActivityLog activity;

  @Override
  public OrderResponse createOrder(
      OrderRequest request, UUID userId, String userEmail, String idempotencyKey) {
    orderRequestValidator.validateCreate(request, userId);

    String durableKey = idempotencyKey == null || idempotencyKey.isBlank() ? null : idempotencyKey;
    if (durableKey != null) {
      Order existing =
          orderRepository.findByUserIdAndIdempotencyKey(userId, durableKey).orElse(null);
      if (existing != null) {
        return orderMapper.toResponse(existing);
      }
    }

    List<OrderItem> items = new ArrayList<>();
    for (OrderItemRequest item : request.getItems()) {
      ProductResponse p;
      try {
        p = productClient.getProduct(item.getProductId());
      } catch (ResourceNotFoundException e) {
        throw new OrderValidationException("Product not found: " + item.getProductId());
      }
      if (!Boolean.TRUE.equals(p.getActive())) {
        throw new OrderValidationException("Product not available: " + p.getId());
      }
      if (userId.equals(p.getSellerId())) {
        throw new OrderValidationException("You cannot buy your own product: " + p.getName());
      }
      BigDecimal unitPrice = p.getPrice();
      BigDecimal lineTotal =
          unitPrice
              .multiply(BigDecimal.valueOf(item.getQuantity()))
              .setScale(2, RoundingMode.HALF_UP);
      items.add(
          OrderItem.builder()
              .lineId(UUID.randomUUID().toString())
              .productId(p.getId())
              .sellerId(p.getSellerId())
              .commissionRate(p.getSellerId() == null ? null : OrderPricing.SELLER_COMMISSION_RATE)
              .sku(p.getSku())
              .productName(p.getName())
              .imageUrl(null)
              .quantity(item.getQuantity())
              .unitPrice(unitPrice)
              .discountAmount(BigDecimal.ZERO)
              .totalPrice(lineTotal)
              .build());
    }

    BigDecimal subtotal =
        items.stream()
            .map(OrderItem::getTotalPrice)
            .reduce(BigDecimal.ZERO, BigDecimal::add)
            .setScale(2, RoundingMode.HALF_UP);
    BigDecimal taxAmount =
        subtotal.multiply(OrderPricing.TAX_RATE).setScale(2, RoundingMode.HALF_UP);
    BigDecimal shippingCost =
        subtotal.compareTo(OrderPricing.FREE_SHIPPING_THRESHOLD) >= 0
            ? BigDecimal.ZERO.setScale(2)
            : OrderPricing.SHIPPING_COST;
    BigDecimal discount = BigDecimal.ZERO.setScale(2);

    if (request.getCouponCode() != null && !request.getCouponCode().isBlank()) {
      ValidateCouponResponse couponRes =
          couponClient.validate(
              new ValidateCouponRequest(
                  request.getCouponCode(), userId, subtotal, OrderPricing.DEFAULT_CURRENCY));
      if (!Boolean.TRUE.equals(couponRes.getValid())) {
        throw new OrderValidationException("Invalid coupon: " + couponRes.getReason());
      }
      discount = couponRes.getDiscountAmount();
    }

    BigDecimal totalAmount = subtotal.add(taxAmount).add(shippingCost).subtract(discount);
    if (totalAmount.compareTo(BigDecimal.ZERO) < 0) totalAmount = BigDecimal.ZERO;

    Order order = new Order();
    order.setOrderNumber(generateOrderNumber());
    order.setUserId(userId);
    order.setIdempotencyKey(durableKey);
    order.setUserEmail(userEmail);
    order.setStatus(OrderStatus.PENDING);
    order.setPaymentStatus(PaymentStatus.PENDING);
    order.setItems(items);
    order.setSubtotal(subtotal);
    order.setTaxAmount(taxAmount);
    order.setShippingCost(shippingCost);
    order.setDiscountAmount(discount);
    order.setTotalAmount(totalAmount);
    order.setCurrency(OrderPricing.DEFAULT_CURRENCY);
    order.setPaymentMethod(request.getPaymentMethod());
    order.setCouponCode(request.getCouponCode());
    order.setNotes(request.getNotes());
    order.setShippingAddress(map(request.getShippingAddress()));
    order.setBillingAddress(map(request.getBillingAddress()));
    order.setCreatedAt(LocalDateTime.now());
    order.setUpdatedAt(LocalDateTime.now());
    order.setOutboxEvents(new ArrayList<>());
    order.setSagaState(checkoutSaga(order));

    try {
      order = orderRepository.save(order);
    } catch (DataIntegrityViolationException exception) {
      if (durableKey == null) {
        throw exception;
      }
      Order winner =
          orderRepository
              .findByUserIdAndIdempotencyKey(userId, durableKey)
              .orElseThrow(() -> exception);
      return orderMapper.toResponse(winner);
    }

    try {
      order = executeSaga(order.getId(), true);
    } catch (RuntimeException exception) {
      log.warn("Checkout could not reserve stock or coupon for order {}", order.getId(), exception);
      throw new OrderValidationException("Unable to reserve checkout resources");
    }
    return orderMapper.toResponse(order);
  }

  private void saveOutboxEvent(Order order, String eventType) {
    saveOutboxEvent(order, eventType, null);
  }

  private void saveOutboxEvent(Order order, String eventType, OrderItem returned) {
    if (order.getOutboxEvents() == null) {
      order.setOutboxEvents(new ArrayList<>());
    }
    OutboxEvent event =
        OutboxEvent.builder()
            .id(UUID.randomUUID().toString())
            .deliveryId(UUID.randomUUID().toString())
            .aggregateType("ORDER")
            .aggregateId(order.getId())
            .eventType(eventType)
            .payload(snapshotPayload(order, eventType, returned))
            .status("PENDING")
            .attempts(0)
            .nextAttemptAt(LocalDateTime.now())
            .createdAt(LocalDateTime.now())
            .build();
    order.getOutboxEvents().add(event);
  }

  @Scheduled(fixedDelayString = "${order.saga.recovery-delay-ms:5000}")
  public void recoverOrders() {
    for (Order order : orderRepository.findOrdersWithRecoverableSaga(LocalDateTime.now())) {
      try {
        executeSaga(order.getId(), false);
      } catch (RuntimeException exception) {
        log.warn("Saga recovery attempt failed for order {}", order.getId(), exception);
      }
    }
  }

  private Order executeSaga(String orderId, boolean propagateFailure) {
    while (true) {
      Order current =
          orderRepository
              .findById(orderId)
              .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));
      SagaState saga = current.getSagaState();
      if (saga == null || saga.getStage() == SagaState.Stage.COMPLETED) {
        return current;
      }
      SagaState.Operation next =
          saga.getOperations().stream()
              .filter(operation -> operation.getStatus() != SagaState.OperationStatus.COMPLETED)
              .findFirst()
              .orElse(null);
      if (next == null) {
        return completeSaga(orderId);
      }

      OperationClaim claim = claimOperation(orderId, next.getId());
      if (claim == null) {
        return orderRepository.findById(orderId).orElse(current);
      }
      try {
        executeOperation(claim.order(), claim.operation());
      } catch (RuntimeException exception) {
        boolean owned =
            updateOwnedOperation(
                orderId,
                next.getId(),
                claim.token(),
                order -> {
                  SagaState failed = order.getSagaState();
                  failed.setStage(SagaState.Stage.RETRYABLE);
                  failed.setAttempts(failed.getAttempts() + 1);
                  failed.setLastError(exception.getMessage());
                  failed.setNextAttemptAt(
                      LocalDateTime.now().plus(retryDelay(failed.getAttempts())));
                  SagaState.Operation operation = operation(failed, next.getId());
                  operation.setLeaseToken(null);
                  operation.setLeaseUntil(null);
                  if (failed.getWorkflow() == SagaState.Workflow.CHECKOUT) {
                    abandonCheckout(order, next.getId());
                  }
                });
        if (propagateFailure && owned) {
          throw exception;
        }
        return orderRepository.findById(orderId).orElse(claim.order());
      }
      updateOwnedOperation(
          orderId,
          next.getId(),
          claim.token(),
          order -> {
            SagaState.Operation operation = operation(order.getSagaState(), next.getId());
            operation.setStatus(SagaState.OperationStatus.COMPLETED);
            operation.setLeaseToken(null);
            operation.setLeaseUntil(null);
            order.getSagaState().setStage(SagaState.Stage.RESERVING);
            order.getSagaState().setNextAttemptAt(LocalDateTime.now().plusSeconds(30));
          });
    }
  }

  /** The customer is told that checkout failed, so the order must never go through later. */
  private void abandonCheckout(Order order, String failedOperationId) {
    order.setStatus(OrderStatus.CANCELLED);
    order.setCancelledAt(LocalDateTime.now());
    order.setUpdatedAt(LocalDateTime.now());
    order.setIdempotencyKey(null); // trying again must create a new order
    SagaState saga = order.getSagaState();
    saga.setWorkflow(SagaState.Workflow.CHECKOUT_FAILURE);
    // The failed call is released too: it may have worked before the connection broke.
    saga.setOperations(
        saga.getOperations().stream()
            .filter(
                step ->
                    step.getStatus() == SagaState.OperationStatus.COMPLETED
                        || step.getId().equals(failedOperationId))
            .map(
                step ->
                    sagaOperation(
                        step.getResourceType(),
                        SagaState.Action.RELEASE,
                        step.getResourceId(),
                        step.getQuantity()))
            .toList());
  }

  private void executeOperation(Order order, SagaState.Operation operation) {
    if (operation.getResourceType() == SagaState.ResourceType.COUPON) {
      switch (operation.getAction()) {
        case RESERVE ->
            couponClient.reserve(
                new CouponReservationRequest(
                    order.getCouponCode(),
                    order.getUserId(),
                    order.getId(),
                    order.getSubtotal(),
                    order.getCurrency()));
        case COMMIT -> couponClient.commit(couponTransition(order));
        case RELEASE -> couponClient.release(couponTransition(order));
      }
      return;
    }
    StockReservationRequest command =
        new StockReservationRequest(operation.getQuantity(), order.getId());
    switch (operation.getAction()) {
      case RESERVE -> inventoryClient.reserve(operation.getResourceId(), command);
      case COMMIT -> inventoryClient.commit(operation.getResourceId(), command);
      case RELEASE -> inventoryClient.release(operation.getResourceId(), command);
    }
  }

  private OperationClaim claimOperation(String orderId, String operationId) {
    OptimisticLockingFailureException lastFailure = null;
    for (int attempt = 0; attempt < MAX_OPTIMISTIC_ATTEMPTS; attempt++) {
      Order current =
          orderRepository
              .findById(orderId)
              .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));
      SagaState.Operation operation = operation(current.getSagaState(), operationId);
      LocalDateTime now = LocalDateTime.now();
      if (operation.getStatus() == SagaState.OperationStatus.COMPLETED
          || (operation.getStatus() == SagaState.OperationStatus.IN_PROGRESS
              && operation.getLeaseUntil() != null
              && operation.getLeaseUntil().isAfter(now))) {
        return null;
      }
      String token = UUID.randomUUID().toString();
      operation.setStatus(SagaState.OperationStatus.IN_PROGRESS);
      operation.setLeaseToken(token);
      operation.setLeaseUntil(now.plus(OPERATION_LEASE));
      current.getSagaState().setStage(SagaState.Stage.RESERVING);
      current.getSagaState().setNextAttemptAt(now.plus(OPERATION_LEASE));
      current.getSagaState().setLastError(null);
      try {
        Order claimed = orderRepository.save(current);
        return new OperationClaim(claimed, operation(claimed.getSagaState(), operationId), token);
      } catch (OptimisticLockingFailureException exception) {
        lastFailure = exception;
      }
    }
    throw lastFailure;
  }

  private boolean updateOwnedOperation(
      String orderId, String operationId, String token, Consumer<Order> change) {
    while (true) {
      Order current =
          orderRepository
              .findById(orderId)
              .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));
      SagaState.Operation operation = operation(current.getSagaState(), operationId);
      if (!token.equals(operation.getLeaseToken())
          || operation.getLeaseUntil() == null
          || !operation.getLeaseUntil().isAfter(LocalDateTime.now())) {
        return false;
      }
      change.accept(current);
      try {
        orderRepository.save(current);
        return true;
      } catch (OptimisticLockingFailureException exception) {
        // Keep the owner alive through transient conflicts; the lease remains the deadline.
      }
    }
  }

  private record OperationClaim(Order order, SagaState.Operation operation, String token) {}

  private Order completeSaga(String orderId) {
    return updateOrderWithRetry(
        orderId,
        order -> {
          SagaState saga = order.getSagaState();
          if (saga.getStage() == SagaState.Stage.COMPLETED) {
            return;
          }
          switch (saga.getWorkflow()) {
            case CHECKOUT -> saveOutboxEvent(order, "CREATED");
            case CHECKOUT_FAILURE -> {
              // Nobody was told about this order, so there is nothing to announce.
            }
            case CANCELLATION -> {
              // Announced when it was cancelled. This only gave back the stock and the coupon.
            }
            case PAYMENT_COMPLETION -> {
              order.setPaymentId(saga.getPaymentId());
              order.setPaymentStatus(PaymentStatus.COMPLETED);
              order.setStatus(OrderStatus.CONFIRMED);
              order.setPaidAt(LocalDateTime.now());
              saveOutboxEvent(order, "PAYMENT_COMPLETED");
            }
            case PAYMENT_FAILURE -> {
              order.setPaymentId(saga.getPaymentId());
              order.setPaymentStatus(PaymentStatus.FAILED);
              order.setStatus(OrderStatus.CANCELLED);
              order.setCancelledAt(LocalDateTime.now());
              saveOutboxEvent(order, "PAYMENT_FAILED");
            }
          }
          order.setUpdatedAt(LocalDateTime.now());
          saga.setStage(SagaState.Stage.COMPLETED);
          saga.setNextAttemptAt(null);
          saga.setLastError(null);
        });
  }

  private Order updateOrderWithRetry(String orderId, Consumer<Order> change) {
    return updateOrderWithRetry(orderId, change, orderRepository::save);
  }

  private Order updateOrderWithRetry(
      String orderId, Consumer<Order> change, UnaryOperator<Order> save) {
    OptimisticLockingFailureException lastFailure = null;
    for (int attempt = 0; attempt < MAX_OPTIMISTIC_ATTEMPTS; attempt++) {
      Order current =
          orderRepository
              .findById(orderId)
              .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));
      change.accept(current);
      try {
        return save.apply(current);
      } catch (OptimisticLockingFailureException exception) {
        lastFailure = exception;
      }
    }
    throw lastFailure;
  }

  private SagaState checkoutSaga(Order order) {
    return SagaState.builder()
        .workflow(SagaState.Workflow.CHECKOUT)
        .stage(SagaState.Stage.RESERVING)
        .nextAttemptAt(LocalDateTime.now().plusSeconds(30))
        .operations(operations(order, SagaState.Action.RESERVE))
        .build();
  }

  private SagaState paymentSaga(Order order, String paymentId, SagaState.Workflow workflow) {
    SagaState.Action action =
        workflow == SagaState.Workflow.PAYMENT_COMPLETION
            ? SagaState.Action.COMMIT
            : SagaState.Action.RELEASE;
    return SagaState.builder()
        .workflow(workflow)
        .paymentId(paymentId)
        .stage(SagaState.Stage.RESERVING)
        .nextAttemptAt(LocalDateTime.now().plusSeconds(30))
        .operations(operations(order, action))
        .build();
  }

  private List<SagaState.Operation> operations(Order order, SagaState.Action action) {
    List<SagaState.Operation> operations = new ArrayList<>();
    if (hasCoupon(order)) {
      operations.add(
          sagaOperation(SagaState.ResourceType.COUPON, action, order.getCouponCode(), 0));
    }
    for (OrderItem item : order.getItems()) {
      operations.add(
          sagaOperation(
              SagaState.ResourceType.INVENTORY,
              action,
              item.getProductId(),
              item.getQuantity(),
              item.getLineId()));
    }
    return operations;
  }

  private SagaState.Operation sagaOperation(
      SagaState.ResourceType resourceType,
      SagaState.Action action,
      String resourceId,
      int quantity) {
    return sagaOperation(resourceType, action, resourceId, quantity, resourceId);
  }

  private SagaState.Operation sagaOperation(
      SagaState.ResourceType resourceType,
      SagaState.Action action,
      String resourceId,
      int quantity,
      String identity) {
    return SagaState.Operation.builder()
        .id(action + ":" + resourceType + ":" + resourceId + ":" + identity)
        .resourceType(resourceType)
        .action(action)
        .resourceId(resourceId)
        .quantity(quantity)
        .status(SagaState.OperationStatus.PENDING)
        .build();
  }

  private SagaState.Operation operation(SagaState saga, String operationId) {
    return saga.getOperations().stream()
        .filter(operation -> operationId.equals(operation.getId()))
        .findFirst()
        .orElseThrow(() -> new IllegalStateException("Missing saga operation " + operationId));
  }

  private Duration retryDelay(int attempts) {
    return Duration.ofSeconds(Math.min(60, Math.max(1, attempts) * 5L));
  }

  private String snapshotPayload(Order order, String eventType, OrderItem returned) {
    List<OrderEvent.Item> items =
        order.getItems() == null
            ? List.of()
            : order.getItems().stream()
                .map(
                    item ->
                        OrderEvent.Item.builder()
                            .productId(item.getProductId())
                            .sku(item.getSku())
                            .quantity(item.getQuantity())
                            .unitPrice(item.getUnitPrice())
                            .build())
                .toList();
    OrderEvent event =
        OrderEvent.orderEventBuilder()
            .type(eventType(eventType, order.getStatus()))
            .orderId(order.getId())
            .orderNumber(order.getOrderNumber())
            .userId(order.getUserId())
            .userEmail(order.getUserEmail())
            .totalAmount(order.getTotalAmount())
            .currency(order.getCurrency())
            .items(items)
            .returnedProductId(returned == null ? null : returned.getProductId())
            .refundAmount(returned == null ? null : returned.getRefundAmount())
            .courier(order.getCourier())
            .trackingNumber(order.getTrackingNumber())
            .build();
    try {
      return objectMapper.writeValueAsString(event);
    } catch (JacksonException exception) {
      throw new IllegalStateException("Unable to snapshot order event", exception);
    }
  }

  private OrderEvent.Type eventType(String eventType, OrderStatus status) {
    return switch (eventType) {
      case "CANCELLED" -> OrderEvent.Type.CANCELLED;
      case "PAYMENT_COMPLETED" -> OrderEvent.Type.PAYMENT_COMPLETED;
      case "PAYMENT_FAILED" -> OrderEvent.Type.PAYMENT_FAILED;
      case "RETURN_APPROVED" -> OrderEvent.Type.RETURN_APPROVED;
      case "RETURN_REJECTED" -> OrderEvent.Type.RETURN_REJECTED;
      case "STATUS_CHANGED" ->
          switch (status) {
            case CONFIRMED -> OrderEvent.Type.CONFIRMED;
            case PROCESSING -> OrderEvent.Type.PROCESSING;
            case SHIPPED -> OrderEvent.Type.SHIPPED;
            case DELIVERED -> OrderEvent.Type.DELIVERED;
            case CANCELLED -> OrderEvent.Type.CANCELLED;
            case REFUNDED -> OrderEvent.Type.REFUNDED;
            default -> OrderEvent.Type.CREATED;
          };
      default -> OrderEvent.Type.CREATED;
    };
  }

  /**
   * Cancels at once. The saga then gives stock and coupon back, and the event makes payment-service
   * give the money back.
   */
  private Order cancel(String orderId, Predicate<Order> wanted) {
    Order cancelled =
        updateOrderWithRetry(
            orderId,
            order -> {
              if (!wanted.test(order)) return;
              order.setStatus(OrderStatus.CANCELLED);
              order.setCancelledAt(LocalDateTime.now());
              order.setUpdatedAt(LocalDateTime.now());
              order.setSagaState(paymentSaga(order, null, SagaState.Workflow.CANCELLATION));
              saveOutboxEvent(order, "CANCELLED");
            });
    try {
      return executeSaga(orderId, false);
    } catch (RuntimeException exception) {
      log.warn("Release deferred for cancelled order {}", orderId, exception);
      return cancelled;
    }
  }

  @Scheduled(fixedDelayString = "${order.unpaid.check-delay-ms:60000}")
  public void cancelUnpaidOrders() {
    for (String orderId :
        orderRepository.findUnpaidOrderIds(LocalDateTime.now().minus(PAYMENT_WINDOW))) {
      try {
        cancel(orderId, OrderServiceImpl::isUnpaid);
        log.info("Cancelled order {} because it was not paid in time", orderId);
      } catch (RuntimeException exception) {
        log.warn("Could not cancel unpaid order {}", orderId, exception);
      }
    }
  }

  /** False as soon as a payment result is being applied. */
  private static boolean isUnpaid(Order order) {
    SagaState saga = order.getSagaState();
    return order.getStatus() == OrderStatus.PENDING
        && saga != null
        && saga.getWorkflow() == SagaState.Workflow.CHECKOUT
        && saga.getStage() == SagaState.Stage.COMPLETED;
  }

  @Override
  public OrderResponse getOrder(String orderId) {
    return orderMapper.toResponse(
        orderRepository
            .findById(orderId)
            .orElseThrow(() -> new ResourceNotFoundException("Order", orderId)));
  }

  @Override
  public OrderResponse getOrderByNumber(String orderNumber) {
    return orderMapper.toResponse(
        orderRepository
            .findByOrderNumber(orderNumber)
            .orElseThrow(() -> new ResourceNotFoundException("Order", orderNumber)));
  }

  @Override
  public Page<OrderResponse> getUserOrders(UUID userId, Pageable pageable) {
    return orderRepository.findByUserId(userId, pageable).map(orderMapper::toResponse);
  }

  @Override
  public Page<OrderResponse> getAllOrders(Pageable pageable) {
    return orderRepository.findAll(pageable).map(orderMapper::toResponse);
  }

  @Override
  public Page<OrderResponse> getOrdersByStatus(OrderStatus status, Pageable pageable) {
    return orderRepository.findByStatus(status, pageable).map(orderMapper::toResponse);
  }

  @Override
  public Page<OrderResponse> getReturns(Pageable pageable) {
    return orderRepository.findWithReturns(pageable).map(orderMapper::toResponse);
  }

  @Override
  public Page<SellerOrder> getSellerOrders(UUID sellerId, Pageable pageable) {
    return orderRepository
        .findBySellerId(sellerId, pageable)
        .map(
            order -> {
              SellerOrder seen =
                  orderMapper
                      .toSellerOrder(order)
                      .items(
                          order.getItems().stream()
                              .filter(item -> sellerId.equals(item.getSellerId()))
                              .map(orderMapper::toResponse)
                              .toList());
              boolean ended =
                  order.getStatus() == OrderStatus.CANCELLED
                      || order.getStatus() == OrderStatus.REFUNDED;
              return ended ? seen.shippingAddress(null) : seen;
            });
  }

  @Override
  public List<ProductSales> getProductSales(int days) {
    LocalDate first = LocalDate.now().minusDays(days - 1L);
    Map<String, Long[]> byProduct = new TreeMap<>();
    for (var row : orderRepository.sumSalesSince(first.atStartOfDay())) {
      int day = (int) ChronoUnit.DAYS.between(first, row.getDay());
      if (day >= days) continue; // sold after midnight while this runs
      byProduct
              .computeIfAbsent(
                  row.getProductId(),
                  id -> Stream.generate(() -> 0L).limit(days).toArray(Long[]::new))[day] =
          row.getUnits();
    }
    return byProduct.entrySet().stream()
        .map(
            e -> {
              List<Long> daily = List.of(e.getValue());
              return new ProductSales()
                  .productId(e.getKey())
                  .sold(daily.stream().mapToLong(Long::longValue).sum())
                  .daily(daily);
            })
        .toList();
  }

  // shortcut: adds up amounts as if every order had the same currency, group by it when the shop
  // sells in a second one
  @Override
  public List<DailyRevenue> getRevenue(int days) {
    LocalDate first = LocalDate.now().minusDays(days - 1L);
    Map<LocalDate, DailyRevenue> byDay = new TreeMap<>();
    for (int i = 0; i < days; i++) {
      LocalDate day = first.plusDays(i);
      byDay.put(day, new DailyRevenue().day(day).orders(0L).revenue(BigDecimal.ZERO));
    }
    for (var row : orderRepository.sumRevenueSince(first.atStartOfDay())) {
      byDay.computeIfPresent(
          row.getDay(), (day, entry) -> entry.orders(row.getOrders()).revenue(row.getRevenue()));
    }
    return List.copyOf(byDay.values());
  }

  @Override
  public List<CustomerTotals> getCustomerTotals() {
    return orderRepository.sumByCustomer().stream()
        .map(
            row ->
                new CustomerTotals()
                    .userId(row.getUserId())
                    .orders(row.getOrders())
                    .spent(row.getSpent())
                    .lastOrderAt(row.getLastOrderAt()))
        .toList();
  }

  @Override
  public OrderResponse updateOrderStatus(String orderId, OrderStatusUpdateRequest request) {
    Order order =
        orderRepository
            .findById(orderId)
            .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));
    OrderStatus newStatus = OrderStatus.valueOf(request.getStatus().getValue());
    String courier = request.getCourier();
    String trackingNumber = request.getTrackingNumber();
    orderRequestValidator.validateTracking(newStatus, courier, trackingNumber);
    if (courier != null && order.getStatus() == OrderStatus.SHIPPED) {
      // A correction of the tracking. The same values again, as after a double click, change
      // nothing.
      if (courier.equals(order.getCourier()) && trackingNumber.equals(order.getTrackingNumber())) {
        return orderMapper.toResponse(order);
      }
    } else {
      orderRequestValidator.validateStatusTransition(order.getStatus(), newStatus);
    }
    LocalDateTime now = LocalDateTime.now();
    order.setStatus(newStatus);
    order.setUpdatedAt(now);
    if (request.getNotes() != null) order.setNotes(request.getNotes());
    switch (newStatus) {
      case SHIPPED -> {
        if (order.getShippedAt() == null) order.setShippedAt(now);
        order.setCourier(courier);
        order.setTrackingNumber(trackingNumber);
      }
      case DELIVERED -> {
        if (order.getShippedAt() == null) order.setShippedAt(now);
        order.setDeliveredAt(now);
      }
      default -> {
        /* no-op */
      }
    }
    saveOutboxEvent(order, "STATUS_CHANGED");
    order = orderRepository.save(order);
    return orderMapper.toResponse(order);
  }

  @Override
  public OrderResponse cancelOrder(String orderId, UUID userId, boolean isAdmin) {
    return orderMapper.toResponse(
        cancel(
            orderId,
            order -> {
              if (!isAdmin && !order.getUserId().equals(userId)) {
                throw new ForbiddenOperationException("Not your order");
              }
              if (order.getStatus() == OrderStatus.SHIPPED
                  || order.getStatus() == OrderStatus.DELIVERED) {
                throw new OrderValidationException("Cannot cancel a shipped or delivered order");
              }
              return order.getStatus() != OrderStatus.CANCELLED
                  && order.getStatus() != OrderStatus.REFUNDED;
            }));
  }

  @Override
  public OrderResponse requestReturn(String orderId, String productId, UUID userId, String reason) {
    return orderMapper.toResponse(
        updateOrderWithRetry(
            orderId,
            order -> {
              if (!order.getUserId().equals(userId)) {
                throw new ForbiddenOperationException("Not your order");
              }
              OrderItem item = item(order, productId);
              if (order.getStatus() != OrderStatus.DELIVERED
                  || order.getDeliveredAt() == null
                  || order.getDeliveredAt().isBefore(LocalDateTime.now().minus(RETURN_WINDOW))) {
                throw new OrderValidationException(
                    "You can return items within 7 days after delivery");
              }
              if (order.getPaymentStatus() != PaymentStatus.COMPLETED
                  && order.getPaymentStatus() != PaymentStatus.PARTIALLY_REFUNDED) {
                throw new OrderValidationException("There is no payment to give back");
              }
              if (item.getReturnStatus() != null) {
                throw new OrderValidationException("You already asked to return this item");
              }
              BigDecimal amount = refundAmount(order, item);
              if (amount.compareTo(BigDecimal.ONE) < 0) { // the payment provider refuses less
                throw new OrderValidationException(
                    "You paid too little for this item to return it");
              }
              item.setReturnStatus(ReturnStatus.REQUESTED);
              item.setReturnReason(reason);
              item.setRefundAmount(amount);
              order.setUpdatedAt(LocalDateTime.now());
            }));
  }

  @Override
  public OrderResponse answerReturn(
      String orderId, String productId, boolean approved, String reason) {
    if (!approved && (reason == null || reason.isBlank())) {
      throw new OrderValidationException("Tell the customer why you refuse the return");
    }
    return orderMapper.toResponse(
        updateOrderWithRetry(
            orderId,
            order -> {
              OrderItem item = item(order, productId);
              if (item.getReturnStatus() != ReturnStatus.REQUESTED) {
                throw new OrderValidationException("No return waits for an answer");
              }
              item.setReturnStatus(approved ? ReturnStatus.APPROVED : ReturnStatus.REJECTED);
              item.setReturnAnswer(reason);
              if (approved) {
                BigDecimal refunded = order.getRefundedAmount().add(item.getRefundAmount());
                BigDecimal left = order.getTotalAmount().subtract(refunded);
                if (left.signum() > 0 && left.compareTo(BigDecimal.ONE) < 0) {
                  // The payment provider refuses this, and the customer would wait for nothing.
                  throw new OrderValidationException(
                      "A return must leave nothing or at least 1.00");
                }
                order.setRefundedAmount(refunded);
              }
              order.setUpdatedAt(LocalDateTime.now());
              // The event makes payment-service give the money back.
              saveOutboxEvent(order, approved ? "RETURN_APPROVED" : "RETURN_REJECTED", item);
            },
            order -> {
              OrderItem item = item(order, productId);
              return activity.record(
                  Activity.now(
                      approved ? "Return approved" : "Return refused",
                      order.getOrderNumber(),
                      item.getProductName()
                          + (approved
                              ? ", " + Activity.money(item.getRefundAmount())
                              : ": " + reason)),
                  () -> orderRepository.save(order));
            }));
  }

  private static OrderItem item(Order order, String productId) {
    return order.getItems().stream()
        .filter(item -> item.getProductId().equals(productId))
        .findFirst()
        .orElseThrow(() -> new ResourceNotFoundException("Order item", productId));
  }

  /**
   * The item's part of what was paid without delivery, so with tax and less the coupon. Rounding
   * the running total makes all items together exactly that amount.
   */
  private static BigDecimal refundAmount(Order order, OrderItem returned) {
    BigDecimal paid = order.getTotalAmount().subtract(order.getShippingCost()).max(BigDecimal.ZERO);
    BigDecimal before = BigDecimal.ZERO;
    for (OrderItem item : order.getItems()) {
      if (item == returned) break;
      before = before.add(item.getTotalPrice());
    }
    BigDecimal after = before.add(returned.getTotalPrice());
    return share(paid, after, order.getSubtotal())
        .subtract(share(paid, before, order.getSubtotal()));
  }

  private static BigDecimal share(BigDecimal paid, BigDecimal part, BigDecimal whole) {
    if (whole.signum() == 0) return BigDecimal.ZERO;
    return paid.multiply(part).divide(whole, 2, RoundingMode.HALF_UP);
  }

  @Override
  public void onPaymentResult(String orderId, String paymentId, PaymentStatus paymentStatus) {
    Order order = orderRepository.findById(orderId).orElse(null);
    if (order == null) {
      log.warn("Received payment result for unknown order {}", orderId);
      return;
    }

    switch (paymentStatus) {
      case COMPLETED -> {
        if (order.getPaymentStatus() == PaymentStatus.COMPLETED) {
          log.info("Ignoring duplicate payment completion for order {}", orderId);
          return;
        }
        startPaymentSaga(orderId, paymentId, SagaState.Workflow.PAYMENT_COMPLETION);
      }
      case FAILED -> {
        if (order.getPaymentStatus() == PaymentStatus.FAILED) {
          log.info("Ignoring duplicate payment failure for order {}", orderId);
          return;
        }
        startPaymentSaga(orderId, paymentId, SagaState.Workflow.PAYMENT_FAILURE);
      }
      case REFUNDED, PARTIALLY_REFUNDED -> {
        onPaymentRefundedInternal(orderId, paymentId, paymentStatus);
      }
      default -> {
        updatePaymentStatusInternal(orderId, paymentId, paymentStatus);
      }
    }
  }

  private void startPaymentSaga(String orderId, String paymentId, SagaState.Workflow workflow) {
    updateOrderWithRetry(
        orderId,
        order -> {
          if (order.getStatus() == OrderStatus.CANCELLED) {
            recordPaymentAfterCancel(order, paymentId, workflow);
            return;
          }
          SagaState current = order.getSagaState();
          if (current != null
              && current.getWorkflow() == workflow
              && java.util.Objects.equals(current.getPaymentId(), paymentId)
              && current.getStage() != SagaState.Stage.COMPLETED) {
            return;
          }
          order.setSagaState(paymentSaga(order, paymentId, workflow));
        });
    try {
      executeSaga(orderId, false);
    } catch (RuntimeException exception) {
      log.warn("Payment saga deferred for order {}", orderId, exception);
    }
  }

  /** A payment can still arrive for a cancelled order. Announcing the cancel again refunds it. */
  private void recordPaymentAfterCancel(
      Order order, String paymentId, SagaState.Workflow workflow) {
    boolean paid = workflow == SagaState.Workflow.PAYMENT_COMPLETION;
    if (order.getPaymentStatus() != PaymentStatus.PENDING
        && !(paid && order.getPaymentStatus() == PaymentStatus.FAILED)) {
      return;
    }
    order.setPaymentId(paymentId);
    order.setPaymentStatus(paid ? PaymentStatus.COMPLETED : PaymentStatus.FAILED);
    order.setUpdatedAt(LocalDateTime.now());
    if (paid) saveOutboxEvent(order, "CANCELLED");
  }

  public void onPaymentRefundedInternal(
      String orderId, String paymentId, PaymentStatus paymentStatus) {
    if (orderRepository.findById(orderId).isPresent()) {
      updateOrderWithRetry(
          orderId,
          order -> {
            order.setPaymentId(paymentId);
            order.setPaymentStatus(paymentStatus);
            order.setUpdatedAt(LocalDateTime.now());
            // No event: payment-service tells the customer, and the order status did not change.
          });
    }
  }

  public void updatePaymentStatusInternal(
      String orderId, String paymentId, PaymentStatus paymentStatus) {
    if (orderRepository.findById(orderId).isPresent()) {
      updateOrderWithRetry(
          orderId,
          order -> {
            order.setPaymentId(paymentId);
            order.setPaymentStatus(paymentStatus);
            order.setUpdatedAt(LocalDateTime.now());
          });
    }
  }

  private boolean hasCoupon(Order order) {
    return order.getCouponCode() != null && !order.getCouponCode().isBlank();
  }

  private CouponTransitionRequest couponTransition(Order order) {
    return new CouponTransitionRequest(order.getCouponCode(), order.getUserId(), order.getId());
  }

  private String generateOrderNumber() {
    return "ORD-" + System.currentTimeMillis() + "-" + (1000 + new Random().nextInt(9000));
  }

  private ShippingAddress map(ShippingAddressRequest request) {
    return orderMapper.toEntity(request);
  }

  private BillingAddress map(BillingAddressRequest request) {
    return orderMapper.toEntity(request);
  }
}
