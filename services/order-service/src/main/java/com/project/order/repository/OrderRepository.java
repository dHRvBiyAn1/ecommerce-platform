package com.project.order.repository;

import com.project.order.model.Order;
import com.project.order.model.OrderStatus;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface OrderRepository extends JpaRepository<Order, String> {
  Page<Order> findByUserId(UUID userId, Pageable pageable);

  Optional<Order> findByOrderNumber(String orderNumber);

  Optional<Order> findByUserIdAndIdempotencyKey(UUID userId, String idempotencyKey);

  Page<Order> findByStatus(OrderStatus status, Pageable pageable);

  /** Paid orders only: a seller must not send, or see the address of, an unpaid one. */
  @Query(
      "SELECT o FROM Order o WHERE o.paidAt IS NOT NULL "
          + "AND EXISTS (SELECT 1 FROM o.items i WHERE i.sellerId = :sellerId)")
  Page<Order> findBySellerId(UUID sellerId, Pageable pageable);

  /** Orders with a return, those that wait for an answer first. */
  @Query(
      "SELECT o FROM Order o WHERE EXISTS (SELECT 1 FROM o.items i WHERE i.returnStatus IS NOT NULL) "
          + "ORDER BY CASE WHEN EXISTS (SELECT 1 FROM o.items i WHERE i.returnStatus = REQUESTED) "
          + "THEN 0 ELSE 1 END, o.updatedAt DESC, o.id")
  Page<Order> findWithReturns(Pageable pageable);

  @Query(
      "SELECT o FROM Order o WHERE EXISTS "
          + "(SELECT 1 FROM o.outboxEvents e WHERE e.status = :status)")
  List<Order> findOrdersWithPendingEvents(String status);

  @Query(
      "SELECT o FROM Order o WHERE o.sagaState.stage IN (RESERVING, RETRYABLE) "
          + "AND o.sagaState.nextAttemptAt <= :now")
  List<Order> findOrdersWithRecoverableSaga(LocalDateTime now);

  /** Orders that wait for a payment and whose checkout is finished. */
  @Query(
      "SELECT o.id FROM Order o WHERE o.status = PENDING AND o.createdAt < :before "
          + "AND o.sagaState.workflow = CHECKOUT AND o.sagaState.stage = COMPLETED")
  List<String> findUnpaidOrderIds(LocalDateTime before);

  /** Units sold per product and day, without returns. Unpaid and cancelled orders do not count. */
  @Query(
      "SELECT i.productId AS productId, CAST(o.createdAt AS LocalDate) AS day, "
          + "SUM(i.quantity) AS units FROM Order o JOIN o.items i "
          + "WHERE o.createdAt >= :from AND o.status NOT IN (PENDING, CANCELLED, REFUNDED) "
          + "AND (i.returnStatus IS NULL OR i.returnStatus <> APPROVED) "
          + "GROUP BY i.productId, CAST(o.createdAt AS LocalDate)")
  List<DailySales> sumSalesSince(LocalDateTime from);

  /** Number and value of the paid orders per day, less what was returned. */
  @Query(
      "SELECT CAST(o.createdAt AS LocalDate) AS day, COUNT(o) AS orders, "
          + "SUM(o.totalAmount - o.refundedAmount) AS revenue FROM Order o "
          + "WHERE o.createdAt >= :from AND o.status NOT IN (PENDING, CANCELLED, REFUNDED) "
          + "GROUP BY CAST(o.createdAt AS LocalDate)")
  List<DailyRevenueRow> sumRevenueSince(LocalDateTime from);

  /** What each customer ordered and paid for so far, less what was returned. */
  @Query(
      "SELECT o.userId AS userId, COUNT(o) AS orders, SUM(o.totalAmount - o.refundedAmount) AS spent, "
          + "MAX(o.createdAt) AS lastOrderAt FROM Order o "
          + "WHERE o.status NOT IN (PENDING, CANCELLED, REFUNDED) GROUP BY o.userId")
  List<CustomerTotalsRow> sumByCustomer();

  interface DailyRevenueRow {
    LocalDate getDay();

    long getOrders();

    BigDecimal getRevenue();
  }

  interface CustomerTotalsRow {
    UUID getUserId();

    long getOrders();

    BigDecimal getSpent();

    LocalDateTime getLastOrderAt();
  }

  interface DailySales {
    String getProductId();

    LocalDate getDay();

    long getUnits();
  }
}
