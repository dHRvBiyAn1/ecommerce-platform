package com.project.payment.service.impl;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.payment.model.Payment;
import com.stripe.Stripe;
import com.sun.net.httpserver.HttpServer;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class StripeGatewayTest {

  @Test
  void asksStripeForACardPaymentInPaise() throws Exception {
    AtomicReference<String> sent = new AtomicReference<>();
    HttpServer stripe = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
    stripe.createContext(
        "/v1/payment_intents",
        exchange -> {
          sent.set(
              URLDecoder.decode(
                  new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8),
                  StandardCharsets.UTF_8));
          byte[] answer =
              "{\"id\":\"pi_1\",\"object\":\"payment_intent\",\"client_secret\":\"secret\"}"
                  .getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, answer.length);
          exchange.getResponseBody().write(answer);
          exchange.close();
        });
    stripe.start();
    String realApi = Stripe.getApiBase();
    String realKey = Stripe.apiKey;
    try {
      Stripe.overrideApiBase("http://localhost:" + stripe.getAddress().getPort());
      Stripe.apiKey = "sk_test_unit";
      Payment payment =
          Payment.builder()
              .paymentReference("PAY-1")
              .orderId("order-1")
              .amount(new BigDecimal("1499.50"))
              .currency("INR")
              .build();

      assertThat(new StripeGateway().createIntent(payment).transactionId()).isEqualTo("pi_1");
    } finally {
      Stripe.overrideApiBase(realApi);
      Stripe.apiKey = realKey;
      stripe.stop(0);
    }
    assertThat(sent.get().split("&"))
        .contains(
            "amount=149950",
            "currency=inr",
            "allowed_payment_method_types[0]=card",
            "metadata[paymentReference]=PAY-1");
  }

  @Test
  void stripeRequiresVerifiedWebhookForCompletion() {
    assertThat(new StripeGateway().requiresVerifiedWebhook()).isTrue();
  }

  @Test
  void sandboxKeepsSynchronousProcessingSemantics() {
    assertThat(new SandboxGateway().requiresVerifiedWebhook()).isFalse();
  }

  @ParameterizedTest
  @CsvSource({"requires_payment_method,true", "succeeded,false", "canceled,false"})
  void cancelsOnlyAPaymentThatIsStillOpen(String status, boolean cancels) throws Exception {
    List<String> calls =
        stripeCalls(
            "{\"id\":\"pi_1\",\"object\":\"payment_intent\",\"status\":\"" + status + "\"}",
            () -> new StripeGateway().cancelIntent(paid()));

    assertThat(calls.contains("POST /v1/payment_intents/pi_1/cancel")).isEqualTo(cancels);
  }

  @ParameterizedTest
  @CsvSource({"other,true", "key-1,false"})
  void doesNotRefundTwiceWhenStripeAlreadyHasTheRefund(String known, boolean refunds)
      throws Exception {
    List<String> calls =
        stripeCalls(
            "{\"object\":\"list\",\"data\":[{\"id\":\"re_1\",\"object\":\"refund\",\"metadata\":{\"operation\":\""
                + known
                + "\"}}]}",
            () -> new StripeGateway().refund(paid(), new BigDecimal("10.00"), "x", "key-1"));

    assertThat(calls.contains("POST /v1/refunds")).isEqualTo(refunds);
  }

  private Payment paid() {
    return Payment.builder()
        .paymentReference("PAY-1")
        .transactionId("pi_1")
        .currency("INR")
        .build();
  }

  /** Runs the action against a local server with that answer, and returns the calls made. */
  private List<String> stripeCalls(String answer, Runnable action) throws Exception {
    List<String> calls = new CopyOnWriteArrayList<>();
    HttpServer stripe = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
    stripe.createContext(
        "/",
        exchange -> {
          String call = exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath();
          calls.add(call);
          String reply =
              call.equals("POST /v1/refunds") ? "{\"id\":\"re_2\",\"object\":\"refund\"}" : answer;
          byte[] body = reply.getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    stripe.start();
    String realApi = Stripe.getApiBase();
    String realKey = Stripe.apiKey;
    try {
      Stripe.overrideApiBase("http://localhost:" + stripe.getAddress().getPort());
      Stripe.apiKey = "sk_test_unit";
      action.run();
    } finally {
      Stripe.overrideApiBase(realApi);
      Stripe.apiKey = realKey;
      stripe.stop(0);
    }
    return calls;
  }
}
