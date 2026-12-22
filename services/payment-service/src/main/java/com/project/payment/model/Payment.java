package com.project.payment.model;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "payments")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Payment {
  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private String id;

  @Version private Long version;

  private String paymentReference;

  private String orderId;

  private String orderNumber;
  private UUID userId;
  private String userEmail;

  @Enumerated(EnumType.STRING)
  private PaymentStatus status;

  private String paymentMethod;
  private BigDecimal amount;

  @Builder.Default private BigDecimal refundedAmount = BigDecimal.ZERO;

  private String currency;
  private String transactionId;
  private String gatewayResponse;
  private String failureReason;
  private int retryCount;
  private String description;

  private LocalDateTime createdAt;

  private LocalDateTime updatedAt;

  private LocalDateTime completedAt;
  private String createOperationId;
  private String activeRefundOperationId;
  private String lastRefundOperationId;

  @Builder.Default
  @JdbcTypeCode(SqlTypes.JSON)
  private List<StateTransition> stateTransitions = new ArrayList<>();

  private String lastWebhookProvider;
  private String lastWebhookEventId;

  public record StateTransition(
      String operationId,
      String eventType,
      String outboxId,
      String payload,
      long transitionSequence) {}
}
