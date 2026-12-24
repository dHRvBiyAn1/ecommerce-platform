package com.project.payment.service.impl;

import com.project.common.security.HmacSignatureVerifier;
import com.project.payment.exception.PaymentException;
import com.project.payment.model.Payment;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Takes payments with Razorpay when {@code RAZORPAY_KEY_ID} is set. The customer pays in Razorpay's
 * window in the browser. What the browser says is not trusted: the payment counts as paid when
 * Razorpay's API says so.
 */
@Slf4j
@Component("razorpayGateway")
@ConditionalOnExpression("!'${razorpay.key-id:}'.isEmpty()")
public class RazorpayGateway implements PaymentGateway {

  private static final String FAILED = "The payment provider did not accept the request";

  private final RestClient razorpay;
  private final String keySecret;

  public RazorpayGateway(
      @Value("${razorpay.api-url:https://api.razorpay.com/v1}") String apiUrl,
      @Value("${razorpay.key-id}") String keyId,
      @Value("${razorpay.key-secret}") String keySecret) {
    this.keySecret = keySecret;
    var requests =
        new JdkClientHttpRequestFactory(
            HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build());
    requests.setReadTimeout(Duration.ofSeconds(15));
    razorpay =
        RestClient.builder()
            .baseUrl(apiUrl)
            .requestFactory(requests)
            .defaultHeaders(headers -> headers.setBasicAuth(keyId, keySecret))
            .build();
  }

  @Override
  public String createIntent(Payment payment) {
    // A payment that the bank confirms later than this goes back to the customer.
    Map<String, Object> capture =
        Map.of("automatic_expiry_period", 30, "manual_expiry_period", 30, "refund_speed", "normal");
    Map<String, Object> order =
        Map.of(
            "amount", toMinorUnits(payment.getAmount()),
            "currency", payment.getCurrency(),
            "receipt", payment.getPaymentReference(),
            "payment", Map.of("capture", "automatic", "capture_options", capture));
    return call(() -> razorpay.post().uri("/orders").body(order).retrieve().body(Order.class)).id();
  }

  @Override
  public Optional<String> findPaid(Payment payment) {
    // Payments from the sandbox gateway do not exist at Razorpay.
    if (payment.getTransactionId() == null || !payment.getTransactionId().startsWith("order_")) {
      return Optional.empty();
    }
    Optional<Paid> paid =
        call(
                () ->
                    razorpay
                        .get()
                        .uri("/orders/{id}/payments", payment.getTransactionId())
                        .retrieve()
                        .body(PaidList.class))
            .items()
            .stream()
            .filter(Paid::captured)
            .findFirst();
    paid.ifPresent(
        found -> {
          if (found.amount() != toMinorUnits(payment.getAmount())
              || !payment.getCurrency().equalsIgnoreCase(found.currency())) {
            throw new PaymentException(
                "The paid amount does not match payment " + payment.getPaymentReference());
          }
        });
    return paid.map(Paid::id);
  }

  @Override
  public boolean isSigned(Payment payment, String paidId, String signature) {
    String expected =
        HmacSignatureVerifier.sign(keySecret, payment.getTransactionId() + "|" + paidId);
    return MessageDigest.isEqual(
        expected.getBytes(StandardCharsets.UTF_8), signature.getBytes(StandardCharsets.UTF_8));
  }

  @Override
  public boolean paidOnlyAtProvider() {
    return true;
  }

  @Override
  public boolean confirm(Payment payment) {
    return findPaid(payment).isPresent();
  }

  @Override
  public void refund(Payment payment, BigDecimal amount, String reason, String idempotencyKey) {
    String paidId =
        findPaid(payment)
            .orElseThrow(() -> new PaymentException("This payment was not made with Razorpay"));
    // Razorpay takes each receipt once per payment, so a retry cannot refund twice.
    String receipt =
        UUID.nameUUIDFromBytes(idempotencyKey.getBytes(StandardCharsets.UTF_8)).toString();
    boolean done =
        call(
                () ->
                    razorpay
                        .get()
                        .uri("/payments/{id}/refunds?count=100", paidId)
                        .retrieve()
                        .body(RefundList.class))
            .items()
            .stream()
            .anyMatch(refund -> receipt.equals(refund.receipt()));
    if (done) return;
    call(
        () ->
            razorpay
                .post()
                .uri("/payments/{id}/refund", paidId)
                .body(Map.of("amount", toMinorUnits(amount), "receipt", receipt))
                .retrieve()
                .toBodilessEntity());
  }

  private <T> T call(Supplier<T> request) {
    T answer;
    try {
      answer = request.get();
    } catch (RestClientException exception) {
      log.error("Razorpay call failed: {}", exception.getMessage());
      throw new PaymentException(FAILED, exception);
    }
    if (answer == null) throw new PaymentException(FAILED);
    return answer;
  }

  /** Paise for INR. shortcut: two decimals only, change it before selling in JPY or KRW. */
  private static long toMinorUnits(BigDecimal amount) {
    return amount.setScale(2, RoundingMode.HALF_UP).movePointRight(2).longValueExact();
  }

  private record Order(String id) {}

  private record Paid(String id, long amount, String currency, boolean captured) {}

  private record PaidList(List<Paid> items) {}

  private record Refund(String receipt) {}

  private record RefundList(List<Refund> items) {}
}
