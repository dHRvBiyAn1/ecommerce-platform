package com.project.order.repository;

import com.project.order.model.Order;
import com.project.order.model.OrderStatus;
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

  @Query(
      "SELECT o FROM Order o WHERE EXISTS "
          + "(SELECT 1 FROM o.outboxEvents e WHERE e.status = :status)")
  List<Order> findOrdersWithPendingEvents(String status);

  @Query(
      "SELECT o FROM Order o WHERE o.sagaState.stage IN (RESERVING, RETRYABLE) "
          + "AND o.sagaState.nextAttemptAt <= :now")
  List<Order> findOrdersWithRecoverableSaga(LocalDateTime now);
}
