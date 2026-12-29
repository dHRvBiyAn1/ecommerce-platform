package com.project.order.application.validator;

import com.project.order.exception.OrderValidationException;
import com.project.order.generated.model.BillingAddressRequest;
import com.project.order.generated.model.OrderItemRequest;
import com.project.order.generated.model.OrderRequest;
import com.project.order.generated.model.ShippingAddressRequest;
import com.project.order.model.OrderStatus;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

@Component
public class OrderRequestValidator {

  private static final List<OrderStatus> PAID_STEPS =
      List.of(
          OrderStatus.CONFIRMED,
          OrderStatus.PROCESSING,
          OrderStatus.SHIPPED,
          OrderStatus.DELIVERED);

  public void validateCreate(OrderRequest request, UUID userId) {
    if (request == null || userId == null) {
      throw new OrderValidationException("Order request and user are required");
    }
    if (request.getItems() == null || request.getItems().isEmpty()) {
      throw new OrderValidationException("Order must contain at least one item");
    }
    Set<String> productIds = new HashSet<>();
    for (OrderItemRequest item : request.getItems()) {
      if (item == null || item.getProductId() == null || item.getProductId().isBlank()) {
        throw new OrderValidationException("Product ID is required");
      }
      if (item.getQuantity() == null || item.getQuantity() < 1) {
        throw new OrderValidationException("Quantity must be at least 1");
      }
      // Stock is reserved once per product and order, so a second line would not be reserved.
      if (!productIds.add(item.getProductId())) {
        throw new OrderValidationException("Each product can appear only once in an order");
      }
    }
    validateShippingAddress(request.getShippingAddress());
    validateBillingAddress(request.getBillingAddress());
    if (request.getPaymentMethod() == null || request.getPaymentMethod().isBlank()) {
      throw new OrderValidationException("Payment method is required");
    }
  }

  /** A paid order can skip steps, but it never goes back. */
  public void validateStatusTransition(OrderStatus current, OrderStatus next) {
    int from = PAID_STEPS.indexOf(current);
    if (from < 0 || PAID_STEPS.indexOf(next) <= from) {
      throw new OrderValidationException("Cannot transition order from " + current + " to " + next);
    }
  }

  /** A tracking number is optional, but it needs its courier and a shipped order. */
  public void validateTracking(OrderStatus next, String courier, String trackingNumber) {
    if (courier == null && trackingNumber == null) return;
    if (courier == null || trackingNumber == null) {
      throw new OrderValidationException("Give both the courier and the tracking number");
    }
    if (next != OrderStatus.SHIPPED) {
      throw new OrderValidationException("Only a shipped order can have a tracking number");
    }
  }

  private void validateShippingAddress(ShippingAddressRequest address) {
    if (address == null) {
      return;
    }
    if (isBlank(address.getFullName())
        || isBlank(address.getPhone())
        || isBlank(address.getStreet())
        || isBlank(address.getCity())
        || isBlank(address.getZipCode())
        || isBlank(address.getCountry())) {
      throw new OrderValidationException("Shipping address is invalid");
    }
  }

  private void validateBillingAddress(BillingAddressRequest address) {
    if (address == null) {
      return;
    }
    if (isBlank(address.getFullName())
        || isBlank(address.getPhone())
        || isBlank(address.getStreet())
        || isBlank(address.getCity())
        || isBlank(address.getZipCode())
        || isBlank(address.getCountry())) {
      throw new OrderValidationException("Billing address is invalid");
    }
  }

  private boolean isBlank(String value) {
    return value == null || value.isBlank();
  }
}
