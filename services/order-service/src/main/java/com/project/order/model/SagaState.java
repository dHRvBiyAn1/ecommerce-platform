package com.project.order.model;

import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SagaState {

  public enum Stage {
    RESERVING,
    RETRYABLE,
    COMPLETED
  }

  public enum ResourceType {
    INVENTORY,
    COUPON
  }

  public enum Workflow {
    CHECKOUT,
    CHECKOUT_FAILURE,
    PAYMENT_COMPLETION,
    PAYMENT_FAILURE,
    CANCELLATION
  }

  public enum Action {
    RESERVE,
    COMMIT,
    RELEASE
  }

  public enum OperationStatus {
    PENDING,
    IN_PROGRESS,
    COMPLETED
  }

  @Enumerated(EnumType.STRING)
  private Stage stage;

  @Enumerated(EnumType.STRING)
  private Workflow workflow;

  private int attempts;
  private LocalDateTime nextAttemptAt;
  private String lastError;
  private String paymentId;

  @Builder.Default
  @JdbcTypeCode(SqlTypes.JSON)
  private List<Operation> operations = new ArrayList<>();

  @Data
  @NoArgsConstructor
  @AllArgsConstructor
  @Builder
  public static class Operation {
    private String id;
    private ResourceType resourceType;
    private Action action;
    private String resourceId;
    private int quantity;
    private OperationStatus status;
    private String leaseToken;
    private LocalDateTime leaseUntil;
  }
}
