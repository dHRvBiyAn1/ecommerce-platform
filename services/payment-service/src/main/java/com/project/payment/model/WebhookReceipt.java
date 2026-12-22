package com.project.payment.model;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.LocalDateTime;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "payment_webhook_receipts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WebhookReceipt {
  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private String id;

  @Version private Long version;

  private String provider;
  private String eventId;
  private String eventType;
  private String paymentReference;
  private LocalDateTime receivedAt;
  private String status;
  private String webhookStatus;
  private String transactionId;
  private String failureReason;
  private String outboxId;
  private String payload;
  private Long transitionSequence;
}
