package com.project.payment.repository;

import com.project.payment.model.PaymentOperation;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PaymentOperationRepository extends JpaRepository<PaymentOperation, String> {
  Optional<PaymentOperation> findByOperationAndUserIdAndIdempotencyKey(
      String operation, UUID userId, String idempotencyKey);
}
