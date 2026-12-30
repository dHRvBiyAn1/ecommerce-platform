package com.project.payment.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.project.common.event.PaymentEvent;
import com.project.common.web.Responses;
import com.project.payment.application.validator.PaymentOrderValidator;
import com.project.payment.application.validator.PaymentTransitionValidator;
import com.project.payment.client.OrderClient;
import com.project.payment.controller.PaymentController;
import com.project.payment.exception.PaymentException;
import com.project.payment.generated.integration.order.model.OrderResponse;
import com.project.payment.generated.model.PaymentInitiationResponse;
import com.project.payment.generated.model.PaymentRequest;
import com.project.payment.generated.model.PaymentWebhookRequest;
import com.project.payment.generated.model.VerifyPaymentRequest;
import com.project.payment.kafka.PaymentEventPublisher;
import com.project.payment.model.Payment;
import com.project.payment.model.PaymentOperation;
import com.project.payment.model.PaymentOutboxEvent;
import com.project.payment.model.PaymentStatus;
import com.project.payment.model.WebhookReceipt;
import com.project.payment.repository.PaymentOperationRepository;
import com.project.payment.repository.PaymentOutboxRepository;
import com.project.payment.repository.PaymentRepository;
import com.project.payment.repository.WebhookReceiptRepository;
import com.project.payment.service.impl.PaymentGateway;
import com.project.payment.service.impl.PaymentOutboxRelay;
import com.project.payment.service.impl.PaymentServiceImpl;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.test.util.ReflectionTestUtils;
import tools.jackson.databind.ObjectMapper;

class PaymentDurabilityTest {

  @Test
  void concurrentDifferentCreateKeysForOneOrderProduceOnePaymentAndOneIntent() throws Exception {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    AtomicInteger intents = new AtomicInteger();
    CountDownLatch enteredGateway = new CountDownLatch(1);
    CountDownLatch releaseGateway = new CountDownLatch(1);
    PaymentGateway gateway = gateway();
    when(gateway.createIntent(any()))
        .thenAnswer(
            invocation -> {
              intents.incrementAndGet();
              enteredGateway.countDown();
              releaseGateway.await();
              return "pi-1";
            });
    PaymentServiceImpl service = service(persistence, gateway, order(userId));
    PaymentRequest request = new PaymentRequest("order-1", null, "CARD", null, null, "checkout");

    ExecutorService executor = Executors.newFixedThreadPool(2);
    try {
      Future<PaymentInitiationResponse> first =
          executor.submit(
              () -> service.createPayment(request, userId, "customer@example.com", "create-key-1"));
      enteredGateway.await();
      Future<PaymentInitiationResponse> second =
          executor.submit(
              () -> service.createPayment(request, userId, "customer@example.com", "create-key-2"));
      PaymentInitiationResponse replay = second.get();
      releaseGateway.countDown();
      PaymentInitiationResponse created = first.get();
      assertThat(replay.getPayment().getId()).isEqualTo(created.getPayment().getId());
    } finally {
      releaseGateway.countDown();
      executor.shutdownNow();
    }

    assertThat(intents).hasValue(1);
    assertThat(persistence.payments).hasSize(1);
  }

  @Test
  void concurrentCreateWithTheSameDurableKeyCreatesOnePaymentAndOneGatewayIntent()
      throws Exception {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    AtomicInteger intents = new AtomicInteger();
    CountDownLatch enteredGateway = new CountDownLatch(1);
    CountDownLatch releaseGateway = new CountDownLatch(1);
    PaymentGateway gateway = gateway();
    when(gateway.createIntent(any()))
        .thenAnswer(
            invocation -> {
              intents.incrementAndGet();
              enteredGateway.countDown();
              releaseGateway.await();
              return "pi-1";
            });
    PaymentServiceImpl service = service(persistence, gateway, order(userId));
    PaymentRequest request = new PaymentRequest("order-1", null, "CARD", null, null, "checkout");

    ExecutorService executor = Executors.newFixedThreadPool(2);
    try {
      Future<?> first =
          executor.submit(
              () -> service.createPayment(request, userId, "customer@example.com", "create-key"));
      enteredGateway.await();
      Future<PaymentInitiationResponse> replay =
          executor.submit(
              () -> service.createPayment(request, userId, "customer@example.com", "create-key"));
      replay.get();
      releaseGateway.countDown();
      first.get();
    } finally {
      releaseGateway.countDown();
      executor.shutdownNow();
    }

    assertThat(intents).hasValue(1);
    assertThat(persistence.payments).hasSize(1);
    assertThat(persistence.operations).hasSize(1);
    assertThat(persistence.payments.get(0).getTransactionId()).isEqualTo("pi-1");
    assertThat(persistence.outbox)
        .singleElement()
        .satisfies(
            event -> {
              assertThat(event.getPayload()).contains("\"paymentId\":\"payment-1\"");
              assertThat(event.getPayload()).doesNotContain("ephemeral-secret");
            });
    String snapshot = persistence.outbox.get(0).getPayload();
    persistence.payment("payment-1").setAmount(new BigDecimal("999.00"));
    assertThat(persistence.outbox.get(0).getPayload()).isEqualTo(snapshot).doesNotContain("999.00");
  }

  @Test
  void concurrentRefundWithTheSameDurableKeyCallsGatewayOnceAndPersistsOneRefund()
      throws Exception {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(completedPayment(userId));
    AtomicInteger refunds = new AtomicInteger();
    CountDownLatch enteredGateway = new CountDownLatch(1);
    CountDownLatch releaseGateway = new CountDownLatch(1);
    PaymentGateway gateway = gateway();
    doAnswer(
            invocation -> {
              refunds.incrementAndGet();
              enteredGateway.countDown();
              releaseGateway.await();
              return null;
            })
        .when(gateway)
        .refund(any(), any(), any(), any());
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    ExecutorService executor = Executors.newFixedThreadPool(2);
    try {
      Future<?> first =
          executor.submit(
              () ->
                  service.refundPayment(
                      "payment-1", "requested", new BigDecimal("25.00"), "refund-key"));
      enteredGateway.await();
      Future<?> replay =
          executor.submit(
              () ->
                  service.refundPayment(
                      "payment-1", "requested", new BigDecimal("25.00"), "refund-key"));
      replay.get();
      releaseGateway.countDown();
      first.get();
    } finally {
      releaseGateway.countDown();
      executor.shutdownNow();
    }

    assertThat(refunds).hasValue(1);
    assertThat(persistence.operations)
        .singleElement()
        .satisfies(operation -> assertThat(operation.getOperation()).isEqualTo("REFUND"));
    assertThat(persistence.payment("payment-1").getRefundedAmount()).isEqualByComparingTo("25.00");
    assertThat(persistence.outbox).hasSize(1);
  }

  @Test
  void concurrentDifferentRefundKeysAllowOnlyOneExternalRefundClaim() throws Exception {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(completedPayment(userId));
    AtomicInteger refunds = new AtomicInteger();
    CountDownLatch enteredGateway = new CountDownLatch(1);
    CountDownLatch releaseGateway = new CountDownLatch(1);
    PaymentGateway gateway = gateway();
    doAnswer(
            invocation -> {
              refunds.incrementAndGet();
              enteredGateway.countDown();
              releaseGateway.await();
              return null;
            })
        .when(gateway)
        .refund(any(), any(), any(), any());
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    ExecutorService executor = Executors.newFixedThreadPool(2);
    try {
      Future<?> first =
          executor.submit(
              () ->
                  service.refundPayment(
                      "payment-1", "first", new BigDecimal("75.00"), "refund-key-1"));
      enteredGateway.await();
      Future<?> second =
          executor.submit(
              () ->
                  service.refundPayment(
                      "payment-1", "second", new BigDecimal("75.00"), "refund-key-2"));
      assertThatThrownBy(second::get).hasCauseInstanceOf(PaymentException.class);
      assertThat(persistence.payment("payment-1").getActiveRefundOperationId()).isNotBlank();
      releaseGateway.countDown();
      first.get();
    } finally {
      releaseGateway.countDown();
      executor.shutdownNow();
    }

    assertThat(refunds).hasValue(1);
    assertThat(persistence.payment("payment-1").getRefundedAmount()).isEqualByComparingTo("75.00");
    assertThat(persistence.payment("payment-1").getActiveRefundOperationId()).isNull();
  }

  @Test
  void ambiguousRefundFailureKeepsPaymentBlockedForReconciliation() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(completedPayment(userId));
    AtomicInteger refunds = new AtomicInteger();
    PaymentGateway gateway = gateway();
    doAnswer(
            invocation -> {
              refunds.incrementAndGet();
              throw new IllegalStateException("provider timeout after request");
            })
        .when(gateway)
        .refund(any(), any(), any(), any());
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThatThrownBy(
            () ->
                service.refundPayment(
                    "payment-1", "first", new BigDecimal("75.00"), "refund-key-1"))
        .isInstanceOf(IllegalStateException.class);
    assertThatThrownBy(
            () ->
                service.refundPayment(
                    "payment-1", "second", new BigDecimal("75.00"), "refund-key-2"))
        .isInstanceOf(PaymentException.class)
        .hasMessageContaining("reconciliation");

    assertThat(refunds).hasValue(1);
    assertThat(persistence.payment("payment-1").getActiveRefundOperationId()).isNotBlank();
    assertThat(persistence.operations)
        .extracting(PaymentOperation::getStatus)
        .contains("RECONCILE", "BLOCKED");
  }

  @Test
  void duplicateProviderEventPersistsOneReceiptAndOneTransitionOutbox() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment payment = pendingPayment(userId);
    payment.setTransactionId("pi-1");
    persistence.persist(payment);
    Payment other = pendingPayment(userId);
    other.setId("payment-2");
    other.setPaymentReference("PAY-2");
    other.setTransactionId("pi-2");
    persistence.persist(other);
    PaymentServiceImpl service = service(persistence, gateway(), order(userId));
    PaymentWebhookRequest webhook = new PaymentWebhookRequest("PAY-1", "pi-1", "COMPLETED", null);

    service.handleVerifiedWebhook("razorpay", "evt-1", "payment.captured", "PAY-1", webhook);
    service.handleVerifiedWebhook("razorpay", "evt-1", "payment.captured", "PAY-1", webhook);
    assertThatThrownBy(
            () ->
                service.handleVerifiedWebhook(
                    "razorpay",
                    "evt-1",
                    "payment.captured",
                    "PAY-2",
                    new PaymentWebhookRequest("PAY-2", "pi-2", "COMPLETED", null)))
        .isInstanceOf(PaymentException.class)
        .hasMessageContaining("event ID");

    assertThat(persistence.receipts).hasSize(1);
    assertThat(persistence.outbox).hasSize(1);
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.COMPLETED);
  }

  @Test
  void signedLegacyWebhookUsesDurableReceiptDeduplication() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment payment = pendingPayment(userId);
    payment.setTransactionId("pi-1");
    persistence.persist(payment);
    PaymentServiceImpl service = service(persistence, gateway(), order(userId));
    PaymentWebhookRequest webhook = new PaymentWebhookRequest("PAY-1", "pi-1", "COMPLETED", null);

    service.handlePaymentWebhook("PAY-1", webhook);
    service.handlePaymentWebhook("PAY-1", webhook);

    assertThat(persistence.receipts).hasSize(1);
    assertThat(persistence.outbox).hasSize(1);
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.COMPLETED);
  }

  @Test
  void missingWebhookSaveResultJournalFailsBeforeAcknowledgementAndCanReplay() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment payment = pendingPayment(userId);
    payment.setTransactionId("pi-1");
    persistence.persist(payment);
    when(persistence.paymentRepository.save(any(Payment.class)))
        .thenAnswer(
            invocation -> {
              Payment saved = persistence.savePayment(invocation.getArgument(0));
              saved.setStateTransitions(null);
              return saved;
            });
    PaymentServiceImpl service = service(persistence, gateway(), order(userId));
    PaymentWebhookRequest webhook = new PaymentWebhookRequest("PAY-1", "pi-1", "COMPLETED", null);

    assertThatThrownBy(
            () ->
                service.handleVerifiedWebhook(
                    "razorpay", "evt-missing-result", "payment.captured", "PAY-1", webhook))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("Persisted payment state transition is missing");
    assertThat(persistence.outbox).isEmpty();
    assertThat(persistence.receipts)
        .singleElement()
        .satisfies(receipt -> assertThat(receipt.getStatus()).isNotEqualTo("COMPLETED"));

    when(persistence.paymentRepository.save(any(Payment.class)))
        .thenAnswer(invocation -> persistence.savePayment(invocation.getArgument(0)));
    service.handleVerifiedWebhook(
        "razorpay", "evt-missing-result", "payment.captured", "PAY-1", webhook);
    assertThat(persistence.outbox).hasSize(1);
    assertThat(persistence.receipts)
        .singleElement()
        .satisfies(receipt -> assertThat(receipt.getStatus()).isEqualTo("COMPLETED"));
  }

  @Test
  void missingOperationSaveResultJournalFailsBeforeOutboxAndCanReplay() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(pendingPayment(userId));
    when(persistence.paymentRepository.save(any(Payment.class)))
        .thenAnswer(
            invocation -> {
              Payment saved = persistence.savePayment(invocation.getArgument(0));
              saved.setStateTransitions(null);
              return saved;
            });
    PaymentServiceImpl service = service(persistence, gateway(), order(userId));

    assertThatThrownBy(() -> service.cancelPaymentByOrderId("order-1"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("Persisted payment state transition is missing");
    assertThat(persistence.outbox).isEmpty();
    assertThat(persistence.operations)
        .singleElement()
        .satisfies(operation -> assertThat(operation.getStatus()).isNotEqualTo("COMPLETED"));

    when(persistence.paymentRepository.save(any(Payment.class)))
        .thenAnswer(invocation -> persistence.savePayment(invocation.getArgument(0)));
    service.cancelPaymentByOrderId("order-1");
    assertThat(persistence.outbox).hasSize(1);
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.CANCELLED);
  }

  @Test
  void aCancelWaitsUntilTheProviderCanSayThatNobodyPaid() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment pending = pendingPayment(userId);
    pending.setTransactionId("pi-1");
    persistence.persist(pending);
    PaymentGateway gateway = gateway();
    when(gateway.findPaid(any()))
        .thenThrow(new PaymentException("Razorpay is down"))
        .thenReturn(Optional.empty());
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThatThrownBy(() -> service.cancelPaymentByOrderId("order-1"))
        .isInstanceOf(PaymentException.class);
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.PENDING);

    service.recoverCancelsAndRefunds();
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.CANCELLED);
    assertThat(persistence.outbox)
        .extracting(PaymentOutboxEvent::getEventType)
        .containsExactly("CANCELLED");
  }

  @Test
  void aPaymentMadeJustBeforeTheCancelIsRefunded() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment pending = pendingPayment(userId);
    pending.setTransactionId("order_1");
    persistence.persist(pending);
    PaymentGateway gateway = gateway();
    when(gateway.findPaid(any())).thenReturn(Optional.of("pay_1"));

    service(persistence, gateway, order(userId)).cancelPaymentByOrderId("order-1");

    verify(gateway).refund(any(), eq(new BigDecimal("100.00")), any(), any());
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.REFUNDED);
    assertThat(persistence.outbox)
        .extracting(PaymentOutboxEvent::getEventType)
        .containsExactly("COMPLETED", "REFUNDED");
  }

  @Test
  void readingAPaymentAsksTheProviderUntilItIsPaid() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment pending = pendingPayment(userId);
    pending.setTransactionId("order_1");
    persistence.persist(pending);
    PaymentGateway gateway = gateway();
    when(gateway.findPaid(any()))
        .thenThrow(new PaymentException("Razorpay is down"))
        .thenReturn(Optional.empty(), Optional.of("pay_1"));
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThat(service.getPayment("payment-1").getStatus()).hasToString("PENDING");
    assertThat(service.getPayment("payment-1").getStatus()).hasToString("PENDING");
    assertThat(service.getPayment("payment-1").getStatus()).hasToString("COMPLETED");
    service.getPayment("payment-1");

    verify(gateway, org.mockito.Mockito.times(3)).findPaid(any());
    assertThat(persistence.outbox)
        .extracting(PaymentOutboxEvent::getEventType)
        .containsExactly("COMPLETED");
  }

  @Test
  void aWrongSignatureOrOrderIsRefusedAndMarksNothingAsPaid() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment pending = pendingPayment(userId);
    pending.setTransactionId("order_1");
    persistence.persist(pending);
    PaymentGateway gateway = gateway();
    when(gateway.isSigned(any(), eq("pay_1"), eq("good"))).thenReturn(true);
    when(gateway.findPaid(any())).thenReturn(Optional.of("pay_1"));
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    for (VerifyPaymentRequest wrong :
        List.of(
            new VerifyPaymentRequest("pay_1", "order_1", "bad"),
            new VerifyPaymentRequest("pay_1", "order_2", "good"))) {
      assertThatThrownBy(() -> service.verifyPayment("payment-1", wrong))
          .isInstanceOf(PaymentException.class)
          .hasMessageContaining("signature");
    }
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.PENDING);

    assertThat(
            service
                .verifyPayment("payment-1", new VerifyPaymentRequest("pay_1", "order_1", "good"))
                .getStatus())
        .hasToString("COMPLETED");
  }

  @Test
  void anAmountBelowTheProviderMinimumIsRefusedBeforeAPaymentIsMade() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    PaymentGateway gateway = gateway();
    when(gateway.paidOnlyAtProvider()).thenReturn(true);
    OrderClient orders = order(userId);
    orders.getOrder("order-1").getData().setTotalAmount(new BigDecimal("0.99"));
    PaymentServiceImpl service = service(persistence, gateway, orders);

    assertThatThrownBy(
            () ->
                service.createPayment(
                    new PaymentRequest("order-1", null, "razorpay", null, null, null),
                    userId,
                    null,
                    "key-1"))
        .isInstanceOf(PaymentException.class)
        .hasMessageContaining("1.00");
    assertThat(persistence.payments).isEmpty();
  }

  @Test
  void aPaymentMadeAfterTheCancelIsFoundWhenTheBrowserReportsIt() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment cancelled = pendingPayment(userId);
    cancelled.setTransactionId("order_1");
    cancelled.setStatus(PaymentStatus.CANCELLED);
    persistence.persist(cancelled);
    PaymentGateway gateway = gateway();
    when(gateway.isSigned(any(), any(), any())).thenReturn(true);
    when(gateway.findPaid(any())).thenReturn(Optional.of("pay_1"));
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThat(
            service
                .verifyPayment("payment-1", new VerifyPaymentRequest("pay_1", "order_1", "good"))
                .getStatus())
        .hasToString("COMPLETED");
    assertThat(persistence.outbox) // the order answers this event with a second cancel
        .extracting(PaymentOutboxEvent::getEventType)
        .containsExactly("COMPLETED");
    service.cancelPaymentByOrderId("order-1");

    verify(gateway).refund(any(), eq(new BigDecimal("100.00")), any(), any());
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.REFUNDED);
  }

  @Test
  void aRefundBelowTheProviderMinimumDoesNotBlockTheRefundAfterACancel() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(completedPayment(userId));
    PaymentGateway gateway = gateway();
    when(gateway.paidOnlyAtProvider()).thenReturn(true);
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    for (String amount : List.of("0.99", "99.01")) { // too small, or leaves too little
      assertThatThrownBy(
              () -> service.refundPayment("payment-1", "damaged", new BigDecimal(amount), amount))
          .isInstanceOf(PaymentException.class)
          .hasMessageContaining("1.00");
    }
    assertThat(persistence.operations).isEmpty();
    service.refundPayment("payment-1", "damaged", new BigDecimal("1.00"), "part-1");
    service.cancelPaymentByOrderId("order-1");

    verify(gateway).refund(any(), eq(new BigDecimal("99.00")), any(), any());
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.REFUNDED);
  }

  @Test
  void twoReturnsOfOneOrderAreBothRefundedOnceWhenTheProviderFailsFirst() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(completedPayment(userId));
    PaymentGateway gateway = gateway();
    when(gateway.paidOnlyAtProvider()).thenReturn(true);
    org.mockito.Mockito.doThrow(new PaymentException("balance too low"))
        .doNothing()
        .when(gateway)
        .refund(any(), any(), any(), any());
    PaymentServiceImpl service = service(persistence, gateway, order(userId));
    BigDecimal first = new BigDecimal("30.00");
    BigDecimal second = new BigDecimal("20.50");

    assertThatThrownBy(() -> service.refundReturn("order-1", "lamp", first))
        .hasMessageContaining("balance");
    assertThatThrownBy(() -> service.refundReturn("order-1", "vase", second))
        .hasMessageContaining("Another refund");
    service.refundReturn("order-1", "lamp", first); // Kafka sends both again
    service.refundReturn("order-1", "vase", second);
    service.recoverCancelsAndRefunds();
    service.recoverCancelsAndRefunds();
    service.refundReturn("order-1", "vase", second);

    Payment payment = persistence.payment("payment-1");
    assertThat(payment.getRefundedAmount()).isEqualByComparingTo("50.50");
    assertThat(payment.getStatus()).isEqualTo(PaymentStatus.PARTIALLY_REFUNDED);
    verify(gateway, org.mockito.Mockito.times(2))
        .refund(any(), eq(first), any(), eq("return:order-1:lamp"));
    verify(gateway).refund(any(), eq(second), any(), eq("return:order-1:vase"));
    assertThat(persistence.outbox)
        .extracting(PaymentOutboxEvent::getPayload)
        .satisfiesExactly(
            event -> assertThat(event).contains("\"refundAmount\":30.00"),
            event -> assertThat(event).contains("\"refundAmount\":20.50"));
  }

  @Test
  void openPaymentsAreCheckedLaterEvenWhenOneCheckFails() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment broken = pendingPayment(userId);
    broken.setTransactionId("order_1");
    persistence.persist(broken);
    Payment late = pendingPayment(userId);
    late.setId("payment-2");
    late.setPaymentReference("PAY-2");
    late.setTransactionId("order_2");
    late.setStatus(PaymentStatus.CANCELLED);
    persistence.persist(late);
    when(persistence.paymentRepository.findByStatusInAndCreatedAtAfter(any(), any()))
        .thenReturn(List.of(broken, late));
    PaymentGateway gateway = gateway();
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    service.checkOpenPayments(); // the sandbox has nothing to check
    verify(gateway, org.mockito.Mockito.never()).findPaid(any());

    when(gateway.paidOnlyAtProvider()).thenReturn(true);
    when(gateway.findPaid(any()))
        .thenThrow(new PaymentException("Razorpay is down"))
        .thenReturn(Optional.of("pay_2"));
    service.checkOpenPayments();

    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.PENDING);
    assertThat(persistence.payment("payment-2").getStatus()).isEqualTo(PaymentStatus.COMPLETED);
  }

  @Test
  void aPaidOrderIsRefundedOnceWhenItIsCancelled() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(completedPayment(userId));
    PaymentGateway gateway = gateway();
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    service.cancelPaymentByOrderId("order-1");
    service.cancelPaymentByOrderId("order-1");
    service.recoverCancelsAndRefunds();

    verify(gateway, org.mockito.Mockito.times(1))
        .refund(any(), org.mockito.ArgumentMatchers.eq(new BigDecimal("100.00")), any(), any());
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.REFUNDED);
    assertThat(persistence.outbox)
        .extracting(PaymentOutboxEvent::getEventType)
        .containsExactly("REFUNDED");
    assertThat(persistence.operations).allMatch(o -> "COMPLETED".equals(o.getStatus()));
  }

  @Test
  void aCancelAfterAPartRefundReturnsOnlyTheRest() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(completedPayment(userId));
    PaymentGateway gateway = gateway();
    PaymentServiceImpl service = service(persistence, gateway, order(userId));
    service.refundPayment("payment-1", "damaged", new BigDecimal("30.00"), "part-1");

    service.cancelPaymentByOrderId("order-1");

    verify(gateway)
        .refund(any(), org.mockito.ArgumentMatchers.eq(new BigDecimal("70.00")), any(), any());
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.REFUNDED);
  }

  @Test
  void anInterruptedRefundIsFinishedLaterWithTheSameKey() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(completedPayment(userId));
    List<String> keys = new ArrayList<>();
    PaymentGateway gateway = gateway();
    doAnswer(
            invocation -> {
              keys.add(invocation.getArgument(3));
              if (keys.size() < 3) throw new IllegalStateException("timeout after request");
              return null;
            })
        .when(gateway)
        .refund(any(), any(), any(), any());
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThatThrownBy(() -> service.cancelPaymentByOrderId("order-1"))
        .isInstanceOf(IllegalStateException.class);
    service.recoverCancelsAndRefunds(); // fails again
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.COMPLETED);
    service.recoverCancelsAndRefunds();
    service.recoverCancelsAndRefunds();

    assertThat(keys).hasSize(3).containsOnly(keys.get(0));
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.REFUNDED);
    assertThat(persistence.operations).allMatch(o -> "COMPLETED".equals(o.getStatus()));
    assertThat(persistence.outbox).hasSize(1);
  }

  @Test
  void aPaymentThatArrivesAfterTheCancelIsAcceptedAndThenRefunded() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment pending = pendingPayment(userId);
    pending.setTransactionId("pi-1");
    persistence.persist(pending);
    PaymentGateway gateway = gateway();
    PaymentServiceImpl service = service(persistence, gateway, order(userId));
    service.cancelPaymentByOrderId("order-1");

    service.handleVerifiedWebhook(
        "razorpay",
        "evt-late",
        "payment.captured",
        "PAY-1",
        new PaymentWebhookRequest("PAY-1", "pi-1", "COMPLETED", null));
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.COMPLETED);
    service.cancelPaymentByOrderId("order-1"); // the order answers with a second cancel

    verify(gateway).refund(any(), any(), any(), any());
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.REFUNDED);
  }

  @Test
  void webhookReplayCompletesOutboxAfterAnInterruptedCrossDocumentPhase() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment payment = pendingPayment(userId);
    payment.setTransactionId("pi-1");
    persistence.persist(payment);
    persistence.failNextOutboxInsert = true;
    PaymentServiceImpl service = service(persistence, gateway(), order(userId));
    PaymentWebhookRequest webhook = new PaymentWebhookRequest("PAY-1", "pi-1", "COMPLETED", null);

    assertThatThrownBy(
            () ->
                service.handleVerifiedWebhook(
                    "razorpay", "evt-resume", "payment.captured", "PAY-1", webhook))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("simulated outbox interruption");
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.COMPLETED);
    assertThat(persistence.receipts)
        .singleElement()
        .satisfies(receipt -> assertThat(receipt.getStatus()).isEqualTo("APPLIED"));

    service.handleVerifiedWebhook("razorpay", "evt-resume", "payment.captured", "PAY-1", webhook);

    assertThat(persistence.outbox).hasSize(1);
    assertThat(persistence.receipts)
        .singleElement()
        .satisfies(receipt -> assertThat(receipt.getStatus()).isEqualTo("COMPLETED"));
  }

  @Test
  void processReplayCompletesTerminalOutboxWithoutRepeatingGatewayConfirmation() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(pendingPayment(userId));
    persistence.failOutboxInsertOnAttempt = 2;
    AtomicInteger confirmations = new AtomicInteger();
    PaymentGateway gateway = gateway();
    when(gateway.confirm(any()))
        .thenAnswer(
            invocation -> {
              confirmations.incrementAndGet();
              return true;
            });
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThatThrownBy(() -> service.processPayment("payment-1"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("simulated outbox interruption");
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.COMPLETED);
    assertThat(persistence.outbox).hasSize(1);

    assertThat(service.processPayment("payment-1").getStatus())
        .isEqualTo(com.project.payment.generated.model.PaymentStatus.COMPLETED);

    assertThat(confirmations).hasValue(1);
    assertThat(persistence.outbox)
        .hasSize(2)
        .extracting(PaymentOutboxEvent::getEventType)
        .containsExactlyInAnyOrder("PROCESSING", "COMPLETED");
    assertThat(persistence.outbox).extracting(PaymentOutboxEvent::getId).doesNotHaveDuplicates();
  }

  @Test
  void cancelReplayCompletesOutboxOnceAfterStateSaveInterruption() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(pendingPayment(userId));
    persistence.failOutboxInsertOnAttempt = 1;
    PaymentServiceImpl service = service(persistence, gateway(), order(userId));

    assertThatThrownBy(() -> service.cancelPaymentByOrderId("order-1"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("simulated outbox interruption");
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.CANCELLED);
    assertThat(persistence.outbox).isEmpty();

    service.cancelPaymentByOrderId("order-1");
    service.cancelPaymentByOrderId("order-1");

    assertThat(persistence.outbox)
        .singleElement()
        .satisfies(
            event -> {
              assertThat(event.getEventType()).isEqualTo("CANCELLED");
              assertThat(event.getPayload()).contains("\"paymentId\":\"payment-1\"");
            });
  }

  @Test
  void laterCancellationCannotEraseInterruptedProcessingEvent() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(pendingPayment(userId));
    persistence.failOperationSaveOnAttempt = 2;
    AtomicInteger confirmations = new AtomicInteger();
    PaymentGateway gateway = gateway();
    when(gateway.confirm(any()))
        .thenAnswer(
            invocation -> {
              confirmations.incrementAndGet();
              return true;
            });
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThatThrownBy(() -> service.processPayment("payment-1"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("simulated operation interruption");
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.PROCESSING);
    assertThat(persistence.outbox).isEmpty();

    service.cancelPaymentByOrderId("order-1");
    assertThatThrownBy(() -> service.processPayment("payment-1"))
        .isInstanceOf(PaymentException.class);

    assertThat(confirmations).hasValue(0);
    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.CANCELLED);
    assertThat(persistence.outbox)
        .extracting(PaymentOutboxEvent::getEventType)
        .containsExactlyInAnyOrder("PROCESSING", "CANCELLED");
    assertThat(persistence.outbox)
        .filteredOn(event -> "PROCESSING".equals(event.getEventType()))
        .singleElement()
        .satisfies(event -> assertThat(event.getPayload()).doesNotContain("CANCELLED"));
  }

  @Test
  void relayPublishesRecoveredProcessingBeforeLaterCancellation() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(pendingPayment(userId));
    persistence.failOperationSaveOnAttempt = 2;
    PaymentGateway gateway = gateway();
    when(gateway.confirm(any())).thenReturn(true);
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThatThrownBy(() -> service.processPayment("payment-1"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("simulated operation interruption");
    service.cancelPaymentByOrderId("order-1");
    assertThatThrownBy(() -> service.processPayment("payment-1"))
        .isInstanceOf(PaymentException.class);

    KafkaTemplate<String, Object> kafka = mock(KafkaTemplate.class);
    List<PaymentEvent.Type> publishedTypes = new ArrayList<>();
    when(kafka.send(any(), any(), any()))
        .thenAnswer(
            invocation -> {
              publishedTypes.add(((PaymentEvent) invocation.getArgument(2)).getType());
              return CompletableFuture.completedFuture(null);
            });
    PaymentOutboxRelay relay =
        new PaymentOutboxRelay(
            persistence.outboxRepository,
            new PaymentEventPublisher(
                kafka,
                tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build()));

    relay.relayEvents();
    relay.relayEvents();

    assertThat(publishedTypes)
        .containsExactly(PaymentEvent.Type.PROCESSING, PaymentEvent.Type.CANCELLED);
  }

  @Test
  void relayPublishesRecoveredProcessingBeforeLaterWebhookCompletion() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment payment = pendingPayment(userId);
    payment.setTransactionId("pi-1");
    persistence.persist(payment);
    persistence.failOperationSaveOnAttempt = 2;
    PaymentGateway gateway = gateway();
    when(gateway.confirm(any())).thenReturn(true);
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThatThrownBy(() -> service.processPayment("payment-1"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("simulated operation interruption");
    service.handleVerifiedWebhook(
        "razorpay",
        "evt-completed",
        "payment.captured",
        "PAY-1",
        new PaymentWebhookRequest("PAY-1", "pi-1", "COMPLETED", null));
    assertThatThrownBy(() -> service.processPayment("payment-1"))
        .isInstanceOf(PaymentException.class);

    KafkaTemplate<String, Object> kafka = mock(KafkaTemplate.class);
    List<PaymentEvent.Type> publishedTypes = new ArrayList<>();
    when(kafka.send(any(), any(), any()))
        .thenAnswer(
            invocation -> {
              publishedTypes.add(((PaymentEvent) invocation.getArgument(2)).getType());
              return CompletableFuture.completedFuture(null);
            });
    PaymentOutboxRelay relay =
        new PaymentOutboxRelay(
            persistence.outboxRepository,
            new PaymentEventPublisher(
                kafka,
                tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build()));

    relay.relayEvents();
    relay.relayEvents();

    assertThat(publishedTypes)
        .containsExactly(PaymentEvent.Type.PROCESSING, PaymentEvent.Type.COMPLETED);
  }

  @Test
  void processReplayAfterJournalCompletionInterruptionDoesNotDuplicateOutboxOrGateway() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    persistence.persist(pendingPayment(userId));
    persistence.failOperationCompletionOnAttempt = 2;
    AtomicInteger confirmations = new AtomicInteger();
    PaymentGateway gateway = gateway();
    when(gateway.confirm(any()))
        .thenAnswer(
            invocation -> {
              confirmations.incrementAndGet();
              return true;
            });
    PaymentServiceImpl service = service(persistence, gateway, order(userId));

    assertThatThrownBy(() -> service.processPayment("payment-1"))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("simulated operation completion interruption");
    assertThat(persistence.outbox).hasSize(2);

    assertThat(service.processPayment("payment-1").getStatus())
        .isEqualTo(com.project.payment.generated.model.PaymentStatus.COMPLETED);

    assertThat(confirmations).hasValue(1);
    assertThat(persistence.outbox).hasSize(2);
    assertThat(persistence.outbox).extracting(PaymentOutboxEvent::getId).doesNotHaveDuplicates();
  }

  @Test
  void stalePaymentVersionReloadsBeforeApplyingLegalWebhookTransition() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment payment = pendingPayment(userId);
    payment.setTransactionId("pi-1");
    persistence.persist(payment);
    persistence.failNextPaymentSave = true;

    service(persistence, gateway(), order(userId))
        .handleVerifiedWebhook(
            "razorpay",
            "evt-stale",
            "payment.captured",
            "PAY-1",
            new PaymentWebhookRequest("PAY-1", "pi-1", "COMPLETED", null));

    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.COMPLETED);
    assertThat(persistence.payment("payment-1").getVersion()).isEqualTo(2L);
    assertThat(persistence.outbox).hasSize(1);
  }

  @Test
  void internalWebhookRequiresAValidSignatureAndDispatchesOnlyParsedPayloads() throws Exception {
    com.project.payment.service.PaymentService paymentService =
        mock(com.project.payment.service.PaymentService.class);
    PaymentController controller =
        new PaymentController(
            paymentService,
            mock(com.project.payment.application.validator.PaymentAccessValidator.class));
    org.springframework.mock.web.MockHttpServletRequest request =
        new org.springframework.mock.web.MockHttpServletRequest();
    String payload =
        "{\"paymentReference\":\"PAY-1\",\"transactionId\":\"pi-1\",\"status\":\"COMPLETED\"}";

    assertThat(controller.handleWebhook(request, payload).getStatusCode())
        .isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
    ReflectionTestUtils.setField(controller, "webhookSecret", "whsec_test");
    ReflectionTestUtils.setField(controller, "webhookToleranceSeconds", 300L);
    assertThat(controller.handleWebhook(request, payload).getStatusCode())
        .isEqualTo(HttpStatus.UNAUTHORIZED);
    request.addHeader("X-Webhook-Signature", "invalid");
    assertThat(controller.handleWebhook(request, payload).getStatusCode())
        .isEqualTo(HttpStatus.UNAUTHORIZED);

    request = new org.springframework.mock.web.MockHttpServletRequest();
    request.addHeader("X-Webhook-Signature", signature(payload));
    assertThat(controller.handleWebhook(request, payload).getStatusCode()).isEqualTo(HttpStatus.OK);
    org.mockito.Mockito.verify(paymentService)
        .handleVerifiedWebhook(
            eq("internal"), any(), eq("COMPLETED"), eq("PAY-1"), any(PaymentWebhookRequest.class));

    String malformed = "not-json";
    org.springframework.mock.web.MockHttpServletRequest malformedRequest =
        new org.springframework.mock.web.MockHttpServletRequest();
    malformedRequest.addHeader("X-Webhook-Signature", signature(malformed));
    assertThatThrownBy(() -> controller.handleWebhook(malformedRequest, malformed))
        .isInstanceOf(PaymentException.class)
        .hasMessage("Invalid webhook payload");
  }

  @Test
  void webhookRejectsMismatchedPaymentIntentBeforeTransition() {
    Persistence persistence = new Persistence();
    UUID userId = UUID.randomUUID();
    Payment payment = pendingPayment(userId);
    payment.setTransactionId("pi-owned");
    persistence.persist(payment);

    assertThatThrownBy(
            () ->
                service(persistence, gateway(), order(userId))
                    .handleVerifiedWebhook(
                        "razorpay",
                        "evt-wrong-reference",
                        "payment.captured",
                        "PAY-1",
                        new PaymentWebhookRequest("PAY-1", "pi-other", "COMPLETED", null)))
        .isInstanceOf(PaymentException.class)
        .hasMessageContaining("payment reference");

    assertThat(persistence.payment("payment-1").getStatus()).isEqualTo(PaymentStatus.PENDING);
    assertThat(persistence.receipts).isEmpty();
    assertThat(persistence.outbox).isEmpty();
  }

  @Test
  @SuppressWarnings("unchecked")
  void outboxFailureStaysRetryableAndStaleCallbackCannotCompleteAnotherLease() {
    Persistence persistence = new Persistence();
    String payload = "{\"type\":\"COMPLETED\",\"paymentId\":\"payment-1\",\"amount\":10.00}";
    persistence.outbox.add(
        PaymentOutboxEvent.builder()
            .id("outbox-1")
            .version(0L)
            .paymentId("payment-1")
            .eventType("COMPLETED")
            .payload(payload)
            .attempts(0)
            .nextAttemptAt(LocalDateTime.now().minusSeconds(1))
            .createdAt(LocalDateTime.now())
            .build());
    KafkaTemplate<String, Object> kafka = mock(KafkaTemplate.class);
    CompletableFuture<SendResult<String, Object>> failedSend = new CompletableFuture<>();
    CompletableFuture<SendResult<String, Object>> staleSend = new CompletableFuture<>();
    CompletableFuture<SendResult<String, Object>> currentSend = new CompletableFuture<>();
    when(kafka.send(any(), any(), any())).thenReturn(failedSend, staleSend, currentSend);
    PaymentOutboxRelay relay =
        new PaymentOutboxRelay(
            persistence.outboxRepository,
            new PaymentEventPublisher(
                kafka,
                tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build()));

    relay.relayEvents();
    PaymentOutboxEvent firstLease = persistence.outbox("outbox-1");
    assertThat(firstLease.getLeaseToken()).isNotBlank();
    assertThat(firstLease.getPublishedAt()).isNull();
    assertThat(firstLease.getPayload()).isEqualTo(payload);
    failedSend.completeExceptionally(new IllegalStateException("Kafka unavailable"));
    PaymentOutboxEvent retryable = persistence.outbox("outbox-1");
    assertThat(retryable.getLeaseToken()).isNull();
    assertThat(retryable.getNextAttemptAt()).isNotNull();
    assertThat(retryable.getPublishedAt()).isNull();
    persistence.makeOutboxDue("outbox-1");
    relay.relayEvents();
    persistence.expireLease("outbox-1");
    relay.relayEvents();
    String currentToken = persistence.outbox("outbox-1").getLeaseToken();

    staleSend.completeExceptionally(new IllegalStateException("Kafka unavailable"));
    assertThat(persistence.outbox("outbox-1").getLeaseToken()).isEqualTo(currentToken);
    assertThat(persistence.outbox("outbox-1").getPublishedAt()).isNull();
    currentSend.complete(null);

    PaymentOutboxEvent delivered = persistence.outbox("outbox-1");
    assertThat(delivered.getAttempts()).isEqualTo(3);
    assertThat(delivered.getPublishedAt()).isNotNull();
    assertThat(delivered.getPayload()).isEqualTo(payload);
  }

  @Test
  void legacyOutboxOrderingUsesCreationTimeThenStableId() {
    Persistence persistence = new Persistence();
    LocalDateTime sameTime = LocalDateTime.now().minusMinutes(1);
    LocalDateTime earlier = sameTime.minusMinutes(1);
    persistence.outbox.add(legacyEvent("late-time", sameTime, "payment-time"));
    persistence.outbox.add(legacyEvent("early-time", earlier, "payment-time"));
    persistence.outbox.add(legacyEvent("z-later", sameTime, "payment-id"));
    persistence.outbox.add(legacyEvent("a-earlier", sameTime, "payment-id"));
    List<String> published = new ArrayList<>();
    KafkaTemplate<String, Object> kafka = mock(KafkaTemplate.class);
    when(kafka.send(any(), any(), any()))
        .thenAnswer(
            invocation -> {
              published.add(((PaymentEvent) invocation.getArgument(2)).getPaymentId());
              return CompletableFuture.completedFuture(null);
            });

    new PaymentOutboxRelay(
            persistence.outboxRepository,
            new PaymentEventPublisher(
                kafka,
                tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build()))
        .relayEvents();

    assertThat(published).containsExactly("early-time", "a-earlier");
    assertThat(persistence.outbox("late-time").getPublishedAt()).isNull();
    assertThat(persistence.outbox("early-time").getPublishedAt()).isNotNull();
    assertThat(persistence.outbox("z-later").getPublishedAt()).isNull();
    assertThat(persistence.outbox("a-earlier").getPublishedAt()).isNotNull();
  }

  private PaymentServiceImpl service(
      Persistence persistence, PaymentGateway gateway, OrderClient orderClient) {
    return new PaymentServiceImpl(
        persistence.paymentRepository,
        persistence.operationRepository,
        persistence.receiptRepository,
        persistence.outboxRepository,
        gateway,
        new com.project.payment.generated.mapper.PaymentMapperImpl(),
        orderClient,
        new PaymentOrderValidator(),
        new PaymentTransitionValidator(),
        tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build(),
        new com.project.common.activity.ActivityLog(
            org.mockito.Mockito.mock(org.springframework.jdbc.core.JdbcTemplate.class),
            org.mockito.Mockito.mock(
                org.springframework.transaction.PlatformTransactionManager.class),
            "payment_activity"));
  }

  private PaymentGateway gateway() {
    PaymentGateway gateway = mock(PaymentGateway.class);
    when(gateway.createIntent(any())).thenReturn("pi-1");
    return gateway;
  }

  private OrderClient order(UUID userId) {
    OrderClient orderClient = mock(OrderClient.class);
    when(orderClient.getOrder("order-1"))
        .thenReturn(
            Responses.success(
                new OrderResponse()
                    .id("order-1")
                    .orderNumber("ORD-1")
                    .userId(userId)
                    .status(
                        com.project.payment.generated.integration.order.model.OrderResponse
                            .StatusEnum.fromValue("PENDING"))
                    .totalAmount(new BigDecimal("100.00"))
                    .currency("USD")));
    return orderClient;
  }

  private Payment pendingPayment(UUID userId) {
    return Payment.builder()
        .id("payment-1")
        .version(0L)
        .paymentReference("PAY-1")
        .orderId("order-1")
        .userId(userId)
        .status(PaymentStatus.PENDING)
        .paymentMethod("CARD")
        .amount(new BigDecimal("100.00"))
        .refundedAmount(BigDecimal.ZERO)
        .currency("USD")
        .build();
  }

  private Payment completedPayment(UUID userId) {
    Payment payment = pendingPayment(userId);
    payment.setStatus(PaymentStatus.COMPLETED);
    payment.setTransactionId("pi-1");
    return payment;
  }

  private PaymentOutboxEvent legacyEvent(String id, LocalDateTime createdAt) {
    return legacyEvent(id, createdAt, "payment-1");
  }

  private PaymentOutboxEvent legacyEvent(String id, LocalDateTime createdAt, String paymentId) {
    return PaymentOutboxEvent.builder()
        .id(id)
        .version(0L)
        .paymentId(paymentId)
        .eventType("COMPLETED")
        .payload("{\"paymentId\":\"" + id + "\"}")
        .attempts(0)
        .nextAttemptAt(LocalDateTime.now().minusSeconds(1))
        .createdAt(createdAt)
        .build();
  }

  private String signature(String payload) throws Exception {
    long timestamp = System.currentTimeMillis() / 1000;
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec("whsec_test".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
    byte[] digest = mac.doFinal((timestamp + "." + payload).getBytes(StandardCharsets.UTF_8));
    return "t=" + timestamp + ",v1=" + java.util.HexFormat.of().formatHex(digest);
  }

  private static final class Persistence {
    private final ObjectMapper mapper =
        tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build();
    private final List<Payment> payments = new ArrayList<>();
    private final List<PaymentOperation> operations = new ArrayList<>();
    private final List<WebhookReceipt> receipts = new ArrayList<>();
    private final List<PaymentOutboxEvent> outbox = new ArrayList<>();
    private boolean failNextPaymentSave;
    private boolean failNextOutboxInsert;
    private int failOutboxInsertOnAttempt;
    private int outboxInsertAttempts;
    private int failOperationSaveOnAttempt;
    private int operationSaveAttempts;
    private int failOperationCompletionOnAttempt;
    private int operationCompletionAttempts;
    private final PaymentRepository paymentRepository = mock(PaymentRepository.class);
    private final PaymentOperationRepository operationRepository =
        mock(PaymentOperationRepository.class);
    private final WebhookReceiptRepository receiptRepository = mock(WebhookReceiptRepository.class);
    private final PaymentOutboxRepository outboxRepository = mock(PaymentOutboxRepository.class);

    private Persistence() {
      when(paymentRepository.findById(any()))
          .thenAnswer(invocation -> synchronizedPaymentById(invocation.getArgument(0)));
      when(paymentRepository.findByPaymentReference(any()))
          .thenAnswer(invocation -> synchronizedPaymentByReference(invocation.getArgument(0)));
      when(paymentRepository.findByOrderId(any()))
          .thenAnswer(invocation -> synchronizedPaymentByOrder(invocation.getArgument(0)));
      when(paymentRepository.saveAndFlush(any(Payment.class)))
          .thenAnswer(invocation -> insertPayment(invocation.getArgument(0)));
      when(paymentRepository.save(any(Payment.class)))
          .thenAnswer(invocation -> savePayment(invocation.getArgument(0)));
      when(operationRepository.findByOperationAndUserIdAndIdempotencyKey(any(), any(), any()))
          .thenAnswer(
              invocation ->
                  findOperation(
                      invocation.getArgument(0),
                      invocation.getArgument(1),
                      invocation.getArgument(2)));
      when(operationRepository.saveAndFlush(any(PaymentOperation.class)))
          .thenAnswer(invocation -> insertOperation(invocation.getArgument(0)));
      when(operationRepository.save(any(PaymentOperation.class)))
          .thenAnswer(invocation -> saveOperation(invocation.getArgument(0)));
      when(operationRepository.findUnfinishedCancelsAndRefunds(any()))
          .thenAnswer(
              invocation -> {
                synchronized (this) {
                  return operations.stream()
                      .filter(o -> List.of("CANCEL", "REFUND").contains(o.getOperation()))
                      .filter(o -> !List.of("COMPLETED", "BLOCKED").contains(o.getStatus()))
                      .map(o -> copy(o, PaymentOperation.class))
                      .toList();
                }
              });
      when(receiptRepository.saveAndFlush(any(WebhookReceipt.class)))
          .thenAnswer(invocation -> insertReceipt(invocation.getArgument(0)));
      when(receiptRepository.save(any(WebhookReceipt.class)))
          .thenAnswer(invocation -> saveReceipt(invocation.getArgument(0)));
      when(receiptRepository.findByProviderAndEventId(any(), any()))
          .thenAnswer(
              invocation -> {
                synchronized (this) {
                  String provider = invocation.getArgument(0);
                  String eventId = invocation.getArgument(1);
                  return receipts.stream()
                      .filter(
                          receipt ->
                              provider.equals(receipt.getProvider())
                                  && eventId.equals(receipt.getEventId()))
                      .findFirst()
                      .map(receipt -> copy(receipt, WebhookReceipt.class));
                }
              });
      when(outboxRepository.saveAndFlush(any(PaymentOutboxEvent.class)))
          .thenAnswer(invocation -> insertOutbox(invocation.getArgument(0)));
      when(outboxRepository.findByPublishedAtIsNullAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc(
              any()))
          .thenAnswer(invocation -> dueOutbox(invocation.getArgument(0)));
      when(outboxRepository.findByPaymentIdAndPublishedAtIsNull(any()))
          .thenAnswer(invocation -> unpublishedOutbox(invocation.getArgument(0)));
      when(outboxRepository.findById(any()))
          .thenAnswer(invocation -> findOutbox(invocation.getArgument(0)));
      when(outboxRepository.existsById(any()))
          .thenAnswer(invocation -> findOutbox(invocation.getArgument(0)).isPresent());
      when(outboxRepository.save(any(PaymentOutboxEvent.class)))
          .thenAnswer(invocation -> saveOutbox(invocation.getArgument(0)));
    }

    private synchronized Payment insertPayment(Payment candidate) {
      if (payments.stream()
          .anyMatch(
              payment ->
                  candidate.getOrderId().equals(payment.getOrderId())
                      || candidate.getPaymentReference().equals(payment.getPaymentReference()))) {
        throw new DuplicateKeyException("order_or_reference_unique");
      }
      Payment stored = copy(candidate, Payment.class);
      stored.setId("payment-" + (payments.size() + 1));
      stored.setVersion(0L);
      payments.add(stored);
      return copy(stored, Payment.class);
    }

    private synchronized Payment savePayment(Payment candidate) {
      Payment stored = payment(candidate.getId());
      if (failNextPaymentSave) {
        failNextPaymentSave = false;
        stored.setVersion(stored.getVersion() + 1);
        throw new OptimisticLockingFailureException("simulated stale version");
      }
      if (!java.util.Objects.equals(candidate.getVersion(), stored.getVersion())) {
        throw new OptimisticLockingFailureException("stale version");
      }
      Payment replacement = copy(candidate, Payment.class);
      replacement.setVersion(candidate.getVersion() + 1);
      payments.set(payments.indexOf(stored), replacement);
      return copy(replacement, Payment.class);
    }

    private synchronized PaymentOperation insertOperation(PaymentOperation candidate) {
      Optional<PaymentOperation> duplicate =
          operations.stream()
              .filter(
                  operation ->
                      operation.getOperation().equals(candidate.getOperation())
                          && operation.getUserId().equals(candidate.getUserId())
                          && operation.getIdempotencyKey().equals(candidate.getIdempotencyKey()))
              .findFirst();
      if (duplicate.isPresent()) throw new DuplicateKeyException("operation_user_key_unique");
      PaymentOperation stored = copy(candidate, PaymentOperation.class);
      stored.setId("operation-" + (operations.size() + 1));
      stored.setVersion(0L);
      candidate.setId(stored.getId());
      candidate.setVersion(0L);
      operations.add(stored);
      return copy(stored, PaymentOperation.class);
    }

    private synchronized PaymentOperation saveOperation(PaymentOperation candidate) {
      operationSaveAttempts++;
      if (failOperationSaveOnAttempt == operationSaveAttempts) {
        throw new IllegalStateException("simulated operation interruption");
      }
      if ("COMPLETED".equals(candidate.getStatus())
          && failOperationCompletionOnAttempt == ++operationCompletionAttempts) {
        throw new IllegalStateException("simulated operation completion interruption");
      }
      PaymentOperation replacement = copy(candidate, PaymentOperation.class);
      PaymentOperation stored =
          operations.stream()
              .filter(operation -> operation.getId().equals(replacement.getId()))
              .findFirst()
              .orElseThrow();
      if (!java.util.Objects.equals(candidate.getVersion(), stored.getVersion())) {
        throw new OptimisticLockingFailureException("stale operation version");
      }
      replacement.setVersion(stored.getVersion() + 1);
      operations.replaceAll(
          operation -> operation.getId().equals(replacement.getId()) ? replacement : operation);
      return copy(replacement, PaymentOperation.class);
    }

    private synchronized Optional<PaymentOperation> findOperation(
        String operation, UUID userId, String key) {
      return operations.stream()
          .filter(
              item ->
                  item.getOperation().equals(operation)
                      && item.getUserId().equals(userId)
                      && item.getIdempotencyKey().equals(key))
          .findFirst()
          .map(item -> copy(item, PaymentOperation.class));
    }

    private synchronized WebhookReceipt insertReceipt(WebhookReceipt candidate) {
      if (receipts.stream()
          .anyMatch(
              receipt ->
                  receipt.getProvider().equals(candidate.getProvider())
                      && receipt.getEventId().equals(candidate.getEventId()))) {
        throw new DuplicateKeyException("provider_event_unique");
      }
      WebhookReceipt stored = copy(candidate, WebhookReceipt.class);
      stored.setId("receipt-" + (receipts.size() + 1));
      stored.setVersion(0L);
      candidate.setId(stored.getId());
      candidate.setVersion(0L);
      receipts.add(stored);
      return copy(stored, WebhookReceipt.class);
    }

    private synchronized WebhookReceipt saveReceipt(WebhookReceipt candidate) {
      WebhookReceipt stored =
          receipts.stream()
              .filter(receipt -> receipt.getId().equals(candidate.getId()))
              .findFirst()
              .orElseThrow();
      if (!java.util.Objects.equals(candidate.getVersion(), stored.getVersion())) {
        throw new OptimisticLockingFailureException("stale receipt version");
      }
      WebhookReceipt replacement = copy(candidate, WebhookReceipt.class);
      replacement.setVersion(stored.getVersion() + 1);
      receipts.replaceAll(
          receipt -> receipt.getId().equals(replacement.getId()) ? replacement : receipt);
      return copy(replacement, WebhookReceipt.class);
    }

    private synchronized PaymentOutboxEvent insertOutbox(PaymentOutboxEvent candidate) {
      outboxInsertAttempts++;
      if (failOutboxInsertOnAttempt == outboxInsertAttempts) {
        throw new IllegalStateException("simulated outbox interruption");
      }
      if (failNextOutboxInsert) {
        failNextOutboxInsert = false;
        throw new IllegalStateException("simulated outbox interruption");
      }
      if (candidate.getId() != null
          && outbox.stream().anyMatch(event -> candidate.getId().equals(event.getId()))) {
        throw new DuplicateKeyException("duplicate outbox id");
      }
      PaymentOutboxEvent stored = copy(candidate, PaymentOutboxEvent.class);
      if (stored.getId() == null) stored.setId("outbox-" + (outbox.size() + 1));
      stored.setVersion(0L);
      outbox.add(stored);
      return copy(stored, PaymentOutboxEvent.class);
    }

    private synchronized PaymentOutboxEvent saveOutbox(PaymentOutboxEvent candidate) {
      PaymentOutboxEvent stored = outbox(candidate.getId());
      if (!java.util.Objects.equals(candidate.getVersion(), stored.getVersion())) {
        throw new OptimisticLockingFailureException("stale outbox version");
      }
      PaymentOutboxEvent replacement = copy(candidate, PaymentOutboxEvent.class);
      replacement.setVersion(candidate.getVersion() + 1);
      outbox.set(outbox.indexOf(stored), replacement);
      return copy(replacement, PaymentOutboxEvent.class);
    }

    private synchronized List<PaymentOutboxEvent> dueOutbox(LocalDateTime now) {
      return outbox.stream()
          .filter(event -> event.getPublishedAt() == null && !event.getNextAttemptAt().isAfter(now))
          .map(event -> copy(event, PaymentOutboxEvent.class))
          .toList();
    }

    private synchronized List<PaymentOutboxEvent> unpublishedOutbox(String paymentId) {
      return outbox.stream()
          .filter(event -> paymentId.equals(event.getPaymentId()) && event.getPublishedAt() == null)
          .map(event -> copy(event, PaymentOutboxEvent.class))
          .toList();
    }

    private synchronized Optional<PaymentOutboxEvent> findOutbox(String id) {
      return outbox.stream()
          .filter(event -> event.getId().equals(id))
          .findFirst()
          .map(event -> copy(event, PaymentOutboxEvent.class));
    }

    private synchronized Optional<Payment> synchronizedPaymentById(String id) {
      return payments.stream()
          .filter(payment -> id.equals(payment.getId()))
          .findFirst()
          .map(payment -> copy(payment, Payment.class));
    }

    private synchronized Optional<Payment> synchronizedPaymentByReference(String reference) {
      return payments.stream()
          .filter(payment -> reference.equals(payment.getPaymentReference()))
          .findFirst()
          .map(payment -> copy(payment, Payment.class));
    }

    private synchronized Optional<Payment> synchronizedPaymentByOrder(String orderId) {
      return payments.stream()
          .filter(payment -> orderId.equals(payment.getOrderId()))
          .findFirst()
          .map(payment -> copy(payment, Payment.class));
    }

    private synchronized void persist(Payment payment) {
      payments.add(copy(payment, Payment.class));
    }

    private synchronized Payment payment(String id) {
      return payments.stream()
          .filter(payment -> id.equals(payment.getId()))
          .findFirst()
          .orElseThrow();
    }

    private synchronized PaymentOutboxEvent outbox(String id) {
      return outbox.stream().filter(event -> id.equals(event.getId())).findFirst().orElseThrow();
    }

    private synchronized void expireLease(String id) {
      outbox(id).setLeaseUntil(LocalDateTime.now().minusSeconds(1));
    }

    private synchronized void makeOutboxDue(String id) {
      outbox(id).setNextAttemptAt(LocalDateTime.now().minusSeconds(1));
    }

    private <T> T copy(T value, Class<T> type) {
      return mapper.convertValue(value, type);
    }
  }
}
