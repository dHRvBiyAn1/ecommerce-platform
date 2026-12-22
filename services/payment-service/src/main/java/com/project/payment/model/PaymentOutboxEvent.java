package com.project.payment.model;

import jakarta.persistence.Entity;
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
@Table(name = "payment_outbox")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PaymentOutboxEvent {
  @Id private String id;

  @Version private Long version;

  private String paymentId;
  private String eventType;
  private String payload;
  private Long transitionSequence;
  private int attempts;
  private LocalDateTime nextAttemptAt;
  private LocalDateTime leaseUntil;
  private String leaseToken;
  private LocalDateTime publishedAt;
  private LocalDateTime createdAt;
}
