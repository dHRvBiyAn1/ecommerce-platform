package com.project.payment.service;

import com.project.payment.generated.model.PaymentInitiationResponse;
import com.project.payment.generated.model.PaymentRequest;
import com.project.payment.generated.model.PaymentResponse;
import com.project.payment.generated.model.PaymentWebhookRequest;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

public interface PaymentService {

  PaymentInitiationResponse createPayment(
      PaymentRequest request, UUID userId, String userEmail, String idempotencyKey);

  PaymentResponse getPayment(String paymentId);

  PaymentResponse getPaymentByReference(String reference);

  PaymentResponse getPaymentByOrderId(String orderId);

  List<PaymentResponse> getUserPayments(UUID userId);

  PaymentResponse processPayment(String paymentId);

  PaymentResponse handlePaymentWebhook(String paymentReference, PaymentWebhookRequest webhook);

  PaymentResponse handleVerifiedWebhook(
      String provider,
      String eventId,
      String eventType,
      String paymentReference,
      PaymentWebhookRequest webhook);

  PaymentResponse handleStripeWebhook(
      String eventId,
      String eventType,
      String paymentReference,
      PaymentWebhookRequest webhook,
      long amountReceived,
      String currency);

  PaymentResponse refundPayment(
      String paymentId, String reason, BigDecimal amount, String idempotencyKey);

  void cancelPaymentByOrderId(String orderId);
}
