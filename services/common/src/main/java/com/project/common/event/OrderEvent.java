package com.project.common.event;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
@AllArgsConstructor
@EqualsAndHashCode(callSuper = true)
@Builder(builderMethodName = "orderEventBuilder")
@JsonIgnoreProperties(ignoreUnknown = true)
public class OrderEvent extends BaseEvent {

  public enum Type {
    CREATED,
    CONFIRMED,
    PROCESSING,
    SHIPPED,
    DELIVERED,
    CANCELLED,
    REFUNDED,
    PAYMENT_PENDING,
    PAYMENT_COMPLETED,
    PAYMENT_FAILED,
    RETURN_APPROVED,
    RETURN_REJECTED
  }

  private Type type;
  private String orderId;
  private String orderNumber;
  private UUID userId;
  private String userEmail;
  private BigDecimal totalAmount;
  private String currency;
  private List<Item> items;

  /** Only for returns: which product, and what the customer gets back for it. */
  private String returnedProductId;

  private BigDecimal refundAmount;

  /** Only when a courier brings the order. */
  private String courier;

  private String trackingNumber;

  @Data
  @NoArgsConstructor
  @AllArgsConstructor
  @Builder
  @JsonIgnoreProperties(ignoreUnknown = true)
  public static class Item {
    private String productId;
    private String sku;
    private int quantity;
    private BigDecimal unitPrice;
    private UUID sellerId;
  }
}
