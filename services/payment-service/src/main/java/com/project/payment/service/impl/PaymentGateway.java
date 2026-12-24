package com.project.payment.service.impl;

import com.project.payment.model.Payment;
import java.math.BigDecimal;
import java.util.Optional;

/**
 * Abstraction over the underlying PSP. Implementations:
 *
 * <ul>
 *   <li>{@code SandboxGateway} (default) — deterministic for dev/tests
 *   <li>{@code RazorpayGateway} (when {@code RAZORPAY_KEY_ID} is configured)
 * </ul>
 */
public interface PaymentGateway {

  /** Prepares the payment at the provider and returns its id there. */
  String createIntent(Payment payment);

  /** Whether the provider signed this payment for this order. */
  default boolean isSigned(Payment payment, String paidId, String signature) {
    return false;
  }

  /** Whether only the provider can say that a payment was paid. */
  default boolean paidOnlyAtProvider() {
    return false;
  }

  /** The provider's id of the payment that the customer made, if there is one. */
  default Optional<String> findPaid(Payment payment) {
    return Optional.empty();
  }

  /** Capture / confirm. Returns true on success. */
  boolean confirm(Payment payment);

  /** Issue a refund using the durable operation key at providers that support idempotency. */
  void refund(Payment payment, BigDecimal amount, String reason, String idempotencyKey);
}
