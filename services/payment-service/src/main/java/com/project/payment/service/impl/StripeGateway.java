package com.project.payment.service.impl;

import com.project.payment.exception.PaymentException;
import com.project.payment.model.Payment;
import com.stripe.Stripe;
import com.stripe.exception.StripeException;
import com.stripe.model.PaymentIntent;
import com.stripe.model.Refund;
import com.stripe.net.RequestOptions;
import com.stripe.param.PaymentIntentCreateParams;
import com.stripe.param.RefundCreateParams;
import com.stripe.param.RefundListParams;
import jakarta.annotation.PostConstruct;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Real Stripe integration. Activated when {@code stripe.secret-key} is set (env var {@code
 * STRIPE_SECRET_KEY}). The amounts are converted to the smallest currency unit (paise for INR,
 * cents for USD) per Stripe's convention.
 *
 * <p>3DS / SCA happens client-side: the client confirms the PaymentIntent in the browser; the
 * webhook delivers final state to {@code /webhook/stripe}.
 */
@Slf4j
@Component(value = "stripeGateway")
@org.springframework.boot.autoconfigure.condition.ConditionalOnExpression(
    "!'${stripe.secret-key:}'.isEmpty()")
public class StripeGateway implements PaymentGateway {

  /** A payment that is still processing can succeed. It is refunded when that happens. */
  private static final Set<String> FINISHED = Set.of("succeeded", "canceled", "processing");

  @Value("${stripe.secret-key}")
  private String secretKey;

  @PostConstruct
  public void init() {
    Stripe.apiKey = secretKey;
    Stripe.setMaxNetworkRetries(2);
    log.info("Stripe gateway initialized");
  }

  @Override
  public IntentResult createIntent(Payment payment) {
    long minorUnits = toMinorUnits(payment.getAmount(), payment.getCurrency());
    Map<String, String> metadata = new HashMap<>();
    metadata.put("orderId", payment.getOrderId());
    metadata.put("paymentReference", payment.getPaymentReference());
    if (payment.getUserId() != null) metadata.put("userId", payment.getUserId().toString());

    PaymentIntentCreateParams params =
        PaymentIntentCreateParams.builder()
            .setAmount(minorUnits)
            .setCurrency(payment.getCurrency().toLowerCase())
            .setDescription(payment.getDescription())
            .putAllMetadata(metadata)
            .addAllowedPaymentMethodType(PaymentIntentCreateParams.AllowedPaymentMethodType.CARD)
            .build();
    try {
      RequestOptions opts =
          RequestOptions.builder()
              .setIdempotencyKey("create-intent:" + payment.getPaymentReference())
              .build();
      PaymentIntent intent = PaymentIntent.create(params, opts);
      return new IntentResult(intent.getId(), intent.getClientSecret());
    } catch (StripeException e) {
      log.error("Stripe createIntent failed", e);
      throw new PaymentException("Stripe createIntent failed: " + e.getMessage());
    }
  }

  @Override
  public void cancelIntent(Payment payment) {
    // Payments from the sandbox gateway do not exist at Stripe.
    if (!payment.getTransactionId().startsWith("pi_")) return;
    try {
      PaymentIntent intent = PaymentIntent.retrieve(payment.getTransactionId());
      if (!FINISHED.contains(intent.getStatus())) intent.cancel();
    } catch (StripeException e) {
      throw new PaymentException("Stripe cancel failed: " + e.getMessage());
    }
  }

  @Override
  public boolean confirm(Payment payment) {
    // Confirmation happens client-side via Stripe.js → final status arrives by webhook.
    // We treat this server call as a no-op success.
    return true;
  }

  @Override
  public boolean requiresVerifiedWebhook() {
    return true;
  }

  @Override
  public void refund(Payment payment, BigDecimal amount, String reason, String idempotencyKey) {
    long minorUnits = toMinorUnits(amount, payment.getCurrency());
    try {
      // Stripe forgets idempotency keys after a day, so a late retry looks for its refund first.
      boolean done =
          Refund.list(
                  RefundListParams.builder()
                      .setPaymentIntent(payment.getTransactionId())
                      .setLimit(100L)
                      .build())
              .getData()
              .stream()
              .anyMatch(refund -> idempotencyKey.equals(refund.getMetadata().get("operation")));
      if (done) return;
      RefundCreateParams params =
          RefundCreateParams.builder()
              .setPaymentIntent(payment.getTransactionId())
              .setAmount(minorUnits)
              .setReason(mapReason(reason))
              .putMetadata("operation", idempotencyKey)
              .build();
      RequestOptions opts =
          RequestOptions.builder()
              .setIdempotencyKey("refund:" + payment.getPaymentReference() + ":" + idempotencyKey)
              .build();
      Refund.create(params, opts);
    } catch (StripeException e) {
      log.error("Stripe refund failed", e);
      throw new PaymentException("Stripe refund failed: " + e.getMessage());
    }
  }

  static long toMinorUnits(BigDecimal amount, String currency) {
    // Most currencies have 2 decimals; JPY/KRW have 0. Cover INR/USD/EUR/GBP/CAD/AUD here.
    int scale = "JPY".equalsIgnoreCase(currency) || "KRW".equalsIgnoreCase(currency) ? 0 : 2;
    return amount.setScale(scale, RoundingMode.HALF_UP).movePointRight(scale).longValueExact();
  }

  private RefundCreateParams.Reason mapReason(String reason) {
    if (reason == null) return RefundCreateParams.Reason.REQUESTED_BY_CUSTOMER;
    return switch (reason.toLowerCase()) {
      case "fraudulent" -> RefundCreateParams.Reason.FRAUDULENT;
      case "duplicate" -> RefundCreateParams.Reason.DUPLICATE;
      default -> RefundCreateParams.Reason.REQUESTED_BY_CUSTOMER;
    };
  }
}
