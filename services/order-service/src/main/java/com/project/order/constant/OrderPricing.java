package com.project.order.constant;

import java.math.BigDecimal;

public final class OrderPricing {
  public static final String DEFAULT_CURRENCY = "INR";
  public static final BigDecimal TAX_RATE = new BigDecimal("0.18");
  public static final BigDecimal SHIPPING_COST = new BigDecimal("49.00");
  public static final BigDecimal FREE_SHIPPING_THRESHOLD = new BigDecimal("499.00");

  /**
   * What the shop keeps of the item price. Stored with each item, so a change is for new orders.
   */
  public static final BigDecimal SELLER_COMMISSION_RATE = new BigDecimal("0.10");

  private OrderPricing() {}
}
