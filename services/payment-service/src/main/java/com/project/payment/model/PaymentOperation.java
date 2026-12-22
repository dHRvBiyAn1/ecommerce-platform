package com.project.payment.model;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "payment_operations")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentOperation {
  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private String id;

  @Version private Long version;

  private String operation;
  private UUID userId;
  private String idempotencyKey;
  private String paymentId;
  private String orderId;
  private String status;
  private BigDecimal amount;
  private String reason;
  private LocalDateTime createdAt;
  private LocalDateTime completedAt;
  private String eventType;
  private String outboxId;
  private String payload;
  private Long transitionSequence;
}
