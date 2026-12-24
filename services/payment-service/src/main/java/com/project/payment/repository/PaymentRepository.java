package com.project.payment.repository;

import com.project.payment.model.Payment;
import com.project.payment.model.PaymentStatus;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface PaymentRepository extends JpaRepository<Payment, String> {
  Optional<Payment> findByPaymentReference(String paymentReference);

  Optional<Payment> findByOrderId(String orderId);

  List<Payment> findByUserId(UUID userId);

  List<Payment> findByStatus(PaymentStatus status);

  List<Payment> findByStatusInAndCreatedAtAfter(
      Collection<PaymentStatus> statuses, LocalDateTime createdAfter);
}
