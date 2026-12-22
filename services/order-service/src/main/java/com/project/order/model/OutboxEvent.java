package com.project.order.model;

import jakarta.persistence.Embeddable;
import java.time.LocalDateTime;
import lombok.*;

@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OutboxEvent {
  private String id;
  private String deliveryId;
  private String aggregateType;
  private String aggregateId;
  private String eventType;
  private String payload;
  private String status; // PENDING, PROCESSED, FAILED
  private int attempts;
  private LocalDateTime nextAttemptAt;
  private LocalDateTime leaseUntil;
  private String leaseToken;
  private LocalDateTime publishedAt;
  private LocalDateTime createdAt;
  private LocalDateTime processedAt;
}
