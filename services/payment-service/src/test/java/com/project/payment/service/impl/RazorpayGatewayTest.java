package com.project.payment.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.payment.exception.PaymentException;
import com.project.payment.model.Payment;
import com.sun.net.httpserver.HttpServer;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

class RazorpayGatewayTest {

  private static final String PAID =
      """
      {"items":[
        {"id":"pay_0","amount":149950,"currency":"INR","status":"failed","captured":false},
        {"id":"pay_1","amount":149950,"currency":"INR","status":"captured","captured":true}]}""";

  /** Answers by "METHOD /path". Everything else is a 400, as at Razorpay. */
  private final Map<String, String> answers = new HashMap<>();

  private final List<String> calls = new ArrayList<>();
  private final List<String> bodies = new ArrayList<>();
  private String authorization;
  private HttpServer server;
  private RazorpayGateway gateway;

  @BeforeEach
  void start() throws Exception {
    server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
    server.createContext(
        "/",
        exchange -> {
          String call = exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath();
          calls.add(call);
          bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          authorization = exchange.getRequestHeaders().getFirst("Authorization");
          byte[] body = answers.getOrDefault(call, "{}").getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(answers.containsKey(call) ? 200 : 400, body.length);
          exchange.getResponseBody().write(body);
          exchange.close();
        });
    server.start();
    gateway =
        new RazorpayGateway(
            "http://localhost:" + server.getAddress().getPort(), "rzp_test_unit", "unit");
  }

  @AfterEach
  void stop() {
    server.stop(0);
  }

  @Test
  void createsAnOrderInPaiseThatIsCapturedAutomatically() {
    answers.put("POST /orders", "{\"id\":\"order_1\",\"status\":\"created\"}");

    assertThat(gateway.createIntent(payment())).isEqualTo("order_1");

    assertThat(authorization).startsWith("Basic ");
    JsonNode sent = new ObjectMapper().readTree(bodies.get(0));
    assertThat(sent.path("amount").asLong()).isEqualTo(149950);
    assertThat(sent.path("currency").asString()).isEqualTo("INR");
    assertThat(sent.path("receipt").asString()).isEqualTo("PAY-1");
    assertThat(sent.path("payment").path("capture").asString()).isEqualTo("automatic");
  }

  @Test
  void findsOnlyACapturedPayment() {
    answers.put("GET /orders/order_1/payments", PAID);
    assertThat(gateway.findPaid(payment())).contains("pay_1");
    assertThat(gateway.confirm(payment())).isTrue();
    assertThat(gateway.paidOnlyAtProvider()).isTrue();

    answers.put(
        "GET /orders/order_1/payments", PAID.replace("\"captured\":true", "\"captured\":false"));
    assertThat(gateway.findPaid(payment())).isEmpty();
  }

  @ParameterizedTest
  @ValueSource(strings = {"\"amount\":1", "\"currency\":\"USD\""})
  void refusesAPaymentWithAWrongAmountOrCurrency(String wrong) {
    String field = wrong.substring(0, wrong.indexOf(':'));
    answers.put(
        "GET /orders/order_1/payments", PAID.replaceAll(field + ":(\"INR\"|149950)", wrong));

    assertThatThrownBy(() -> gateway.findPaid(payment()))
        .isInstanceOf(PaymentException.class)
        .hasMessageContaining("does not match");
  }

  @Test
  void doesNotAskRazorpayAboutOtherPayments() {
    Payment sandbox = payment();
    sandbox.setTransactionId("SBX-1");
    assertThat(gateway.findPaid(sandbox)).isEmpty();
    sandbox.setTransactionId(null);
    assertThat(gateway.findPaid(sandbox)).isEmpty();
    assertThatThrownBy(() -> gateway.refund(sandbox, BigDecimal.TEN, "x", "key-1"))
        .hasMessageContaining("not made with Razorpay");
    assertThat(calls).isEmpty();
  }

  @Test
  void acceptsOnlyItsOwnSignature() {
    String signature =
        com.project.common.security.HmacSignatureVerifier.sign("unit", "order_1|pay_1");
    assertThat(gateway.isSigned(payment(), "pay_1", signature)).isTrue();
    assertThat(gateway.isSigned(payment(), "pay_2", signature)).isFalse();
    assertThat(gateway.isSigned(payment(), "pay_1", "")).isFalse();
  }

  @Test
  void refundsOnceForTheSameKey() {
    answers.put("GET /orders/order_1/payments", PAID);
    answers.put("GET /payments/pay_1/refunds", "{\"items\":[{\"receipt\":null}]}");
    answers.put("POST /payments/pay_1/refund", "{\"id\":\"rfnd_1\"}");

    gateway.refund(payment(), new BigDecimal("10.5"), "Order cancelled", "cancel:order-1:0.00");

    JsonNode sent = new ObjectMapper().readTree(bodies.get(bodies.size() - 1));
    assertThat(sent.path("amount").asLong()).isEqualTo(1050);
    String receipt = sent.path("receipt").asString();
    assertThat(receipt).hasSizeLessThanOrEqualTo(40);

    answers.put("GET /payments/pay_1/refunds", "{\"items\":[{\"receipt\":\"" + receipt + "\"}]}");
    gateway.refund(payment(), new BigDecimal("10.5"), "Order cancelled", "cancel:order-1:0.00");
    assertThat(calls).filteredOn("POST /payments/pay_1/refund"::equals).hasSize(1);

    gateway.refund(payment(), new BigDecimal("10.5"), "Order cancelled", "other");
    assertThat(calls).filteredOn("POST /payments/pay_1/refund"::equals).hasSize(2);
  }

  @Test
  void reportsAFailedCall() {
    assertThatThrownBy(() -> gateway.createIntent(payment())).isInstanceOf(PaymentException.class);
    assertThatThrownBy(() -> gateway.findPaid(payment())).isInstanceOf(PaymentException.class);
  }

  private Payment payment() {
    return Payment.builder()
        .paymentReference("PAY-1")
        .transactionId("order_1")
        .amount(new BigDecimal("1499.50"))
        .currency("INR")
        .build();
  }
}
