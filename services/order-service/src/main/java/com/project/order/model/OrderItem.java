package com.project.order.model;

import jakarta.persistence.Embeddable;
import java.math.BigDecimal;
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
  private String sku;
  private String productName;
  private String imageUrl;
  private int quantity;
  private BigDecimal unitPrice;
  private BigDecimal discountAmount;
  private BigDecimal totalPrice;
}
