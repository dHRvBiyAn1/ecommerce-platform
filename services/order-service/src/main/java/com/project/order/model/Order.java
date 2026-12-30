package com.project.order.model;

import jakarta.persistence.AttributeOverride;
import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.Fetch;
import org.hibernate.annotations.FetchMode;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "orders")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Order {
  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private String id;

  @Version private Long version;

  private String orderNumber;

  /** The database sets this when the order is paid. */
  @Column(insertable = false, updatable = false)
  private String invoiceNumber;

  private UUID userId;
  private String idempotencyKey;
  private String userEmail;

  @Enumerated(EnumType.STRING)
  private OrderStatus status;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "order_items", joinColumns = @JoinColumn(name = "order_id"))
  @OrderColumn(name = "position")
  @Fetch(FetchMode.SELECT)
  @BatchSize(size = 100)
  private List<OrderItem> items;

  private BigDecimal subtotal;
  private BigDecimal taxAmount;
  private BigDecimal shippingCost;
  private BigDecimal discountAmount;
  private BigDecimal totalAmount;

  /** What the customer got back for approved returns. */
  @Builder.Default private BigDecimal refundedAmount = BigDecimal.ZERO;

  private String currency;

  @JdbcTypeCode(SqlTypes.JSON)
  private ShippingAddress shippingAddress;

  @JdbcTypeCode(SqlTypes.JSON)
  private BillingAddress billingAddress;

  private String paymentId;
  private String paymentMethod;

  @Enumerated(EnumType.STRING)
  private PaymentStatus paymentStatus;

  private String couponCode;
  private String notes;
  private LocalDateTime createdAt;
  private LocalDateTime updatedAt;
  private LocalDateTime paidAt;
  private LocalDateTime shippedAt;
  private LocalDateTime deliveredAt;
  private LocalDateTime cancelledAt;

  /** Set together while the order is shipped, or never when the shop delivers itself. */
  private String courier;

  private String trackingNumber;

  @Embedded
  @AttributeOverride(name = "stage", column = @Column(name = "saga_stage"))
  @AttributeOverride(name = "workflow", column = @Column(name = "saga_workflow"))
  @AttributeOverride(name = "attempts", column = @Column(name = "saga_attempts"))
  @AttributeOverride(name = "nextAttemptAt", column = @Column(name = "saga_next_attempt_at"))
  @AttributeOverride(name = "lastError", column = @Column(name = "saga_last_error"))
  @AttributeOverride(name = "paymentId", column = @Column(name = "saga_payment_id"))
  @AttributeOverride(name = "operations", column = @Column(name = "saga_operations"))
  private SagaState sagaState;

  @ElementCollection(fetch = FetchType.EAGER)
  @CollectionTable(name = "order_outbox", joinColumns = @JoinColumn(name = "order_id"))
  @OrderColumn(name = "position")
  @Fetch(FetchMode.SELECT)
  @BatchSize(size = 100)
  private List<OutboxEvent> outboxEvents;
}
