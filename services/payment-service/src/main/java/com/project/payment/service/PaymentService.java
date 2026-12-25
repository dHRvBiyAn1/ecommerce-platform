package com.project.payment.service;

import com.project.payment.generated.model.PaymentInitiationResponse;
import com.project.payment.generated.model.PaymentRequest;
import com.project.payment.generated.model.PaymentResponse;
import com.project.payment.generated.model.PaymentWebhookRequest;
import com.project.payment.generated.model.VerifyPaymentRequest;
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

  PaymentResponse verifyPayment(String paymentId, VerifyPaymentRequest request);

  PaymentResponse handlePaymentWebhook(String paymentReference, PaymentWebhookRequest webhook);

  PaymentResponse handleVerifiedWebhook(
      String provider,
      String eventId,
      String eventType,
      String paymentReference,
      PaymentWebhookRequest webhook);

  /** Refunds a returned product once, however often it is called. */
  void refundReturn(String orderId, String productId, BigDecimal amount);

  PaymentResponse refundPayment(
      String paymentId, String reason, BigDecimal amount, String idempotencyKey);

  void cancelPaymentByOrderId(String orderId);
}
