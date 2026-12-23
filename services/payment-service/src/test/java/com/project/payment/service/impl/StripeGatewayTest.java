package com.project.payment.service.impl;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.payment.model.Payment;
import com.stripe.Stripe;
import com.sun.net.httpserver.HttpServer;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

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
}
