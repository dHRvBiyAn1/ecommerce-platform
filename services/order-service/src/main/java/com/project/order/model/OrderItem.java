package com.project.order.model;

import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import java.math.BigDecimal;
import java.util.UUID;
import lombok.*;

@Embeddable
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class OrderItem {
  private String lineId;
  private String productId;

  /** Null for items that were ordered before sellers were stored. */
  private UUID sellerId;

  /** The shop's share of the price. Null for items without a seller. */
  private BigDecimal commissionRate;

  private String sku;
  private String productName;
  private String imageUrl;
  private int quantity;
  private BigDecimal unitPrice;
  private BigDecimal discountAmount;
  private BigDecimal totalPrice;

  /** Null as long as nobody asked for a return. */
  @Enumerated(EnumType.STRING)
  private ReturnStatus returnStatus;

  private String returnReason;
  private String returnAnswer;
  private BigDecimal refundAmount;
}
