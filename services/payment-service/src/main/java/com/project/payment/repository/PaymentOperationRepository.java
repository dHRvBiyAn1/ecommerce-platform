package com.project.payment.repository;

import com.project.payment.model.PaymentOperation;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PaymentOperationRepository extends JpaRepository<PaymentOperation, String> {
  Optional<PaymentOperation> findByOperationAndUserIdAndIdempotencyKey(
      String operation, UUID userId, String idempotencyKey);

  /** Cancels and refunds that were started but did not finish. */
  @Query(
      "SELECT o FROM PaymentOperation o WHERE o.operation IN ('CANCEL', 'REFUND') "
          + "AND o.paymentId IS NOT NULL AND o.createdAt < :before "
          + "AND o.status NOT IN ('COMPLETED', 'BLOCKED')")
  List<PaymentOperation> findUnfinishedCancelsAndRefunds(LocalDateTime before);
}
