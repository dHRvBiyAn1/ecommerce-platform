package com.project.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.common.constant.Topics;
import com.project.common.web.Responses;
import com.project.payment.application.validator.PaymentOrderValidator;
import com.project.payment.application.validator.PaymentTransitionValidator;
import com.project.payment.client.OrderClient;
import com.project.payment.config.ActivityConfig;
import com.project.payment.generated.integration.order.model.OrderResponse;
import com.project.payment.generated.model.PaymentRequest;
import com.project.payment.generated.model.PaymentWebhookRequest;
import com.project.payment.kafka.PaymentEventPublisher;
import com.project.payment.model.Payment;
import com.project.payment.model.PaymentOutboxEvent;
import com.project.payment.model.PaymentStatus;
import com.project.payment.repository.PaymentOutboxRepository;
import com.project.payment.repository.PaymentRepository;
import com.project.payment.repository.WebhookReceiptRepository;
import com.project.payment.service.impl.PaymentGateway;
import com.project.payment.service.impl.PaymentOutboxRelay;
import com.project.payment.service.impl.PaymentServiceImpl;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Sort;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

@Testcontainers
@DataJpaTest(
    properties = {
      "spring.cloud.config.enabled=false",
      "spring.jpa.hibernate.ddl-auto=validate",
      "spring.jpa.properties.hibernate.jdbc.time_zone=UTC"
    })
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(ActivityConfig.class)
@Transactional(propagation = Propagation.NOT_SUPPORTED) // every save commits, as in production
class PaymentPostgresKafkaIntegrationTest {

  @Container
  static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

  @Container
  static final KafkaContainer KAFKA =
      new KafkaContainer(DockerImageName.parse("apache/kafka-native:3.8.0"));

  @Autowired private PaymentRepository payments;

  @Autowired private WebhookReceiptRepository receipts;

  @Autowired private PaymentOutboxRepository outbox;

  @Autowired private com.project.payment.repository.PaymentOperationRepository operations;

  @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;

  @Autowired private ActivityLog activity;

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
  }

  @BeforeEach
  void reset() {
    outbox.deleteAll();
    receipts.deleteAll();
    operations.deleteAll();
    payments.deleteAll();
    jdbc.update("DELETE FROM payment_activity");
  }

  @AfterEach
  void signOut() {
    SecurityContextHolder.clearContext();
  }

  @Test
  void duplicateVerifiedWebhookPersistsOneTransitionAndPublishesOneKafkaEvent() {
    Payment saved =
        payments.save(
            Payment.builder()
                .paymentReference("PAY-1")
                .orderId("order-1")
                .userId(UUID.randomUUID())
                .status(PaymentStatus.PENDING)
                .paymentMethod("CARD")
                .amount(BigDecimal.TEN)
                .currency("USD")
                .transactionId("pi-1")
                .createdAt(LocalDateTime.now())
                .updatedAt(LocalDateTime.now())
                .build());
    PaymentServiceImpl service = service(mock(PaymentGateway.class), mock(OrderClient.class));
    PaymentWebhookRequest webhook = new PaymentWebhookRequest("PAY-1", "pi-1", "COMPLETED", null);

    service.handleVerifiedWebhook("razorpay", "evt-1", "payment.captured", "PAY-1", webhook);
    service.handleVerifiedWebhook("razorpay", "evt-1", "payment.captured", "PAY-1", webhook);

    assertThat(receipts.count()).isEqualTo(1);
    assertThat(outbox.count()).isEqualTo(1);
    assertThat(payments.findById(saved.getId()).orElseThrow().getStatus())
        .isEqualTo(PaymentStatus.COMPLETED);

    try (KafkaConsumer<String, String> consumer = consumer()) {
      consumer.subscribe(List.of(Topics.PAYMENT_EVENTS));
      PaymentOutboxRelay relay =
          new PaymentOutboxRelay(
              outbox,
              new PaymentEventPublisher(
                  kafkaTemplate(),
                  tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build()));
      relay.relayEvents();
      relay.relayEvents();
      Iterable<ConsumerRecord<String, String>> events =
          consumer.poll(Duration.ofSeconds(10)).records(Topics.PAYMENT_EVENTS);
      assertThat(events).hasSize(1);
    }
  }

  @Test
  void repeatedRequestsPayAndRefundOnceAndKeepTheEventsInOrder() throws Exception {
    UUID userId = UUID.randomUUID();
    PaymentGateway gateway = mock(PaymentGateway.class);
    CyclicBarrier bothValidated = new CyclicBarrier(2);
    when(gateway.createIntent(any())).thenReturn("pi-1");
    when(gateway.confirm(any())).thenReturn(true);
    OrderClient orders = mock(OrderClient.class);
    when(orders.getOrder("order-1"))
        .thenAnswer(
            call -> {
              bothValidated.await(5, TimeUnit.SECONDS);
              return Responses.success(
                  new OrderResponse()
                      .id("order-1")
                      .orderNumber("ORD-1")
                      .userId(userId)
                      .status(OrderResponse.StatusEnum.PENDING)
                      .totalAmount(new BigDecimal("10.00"))
                      .currency("USD"));
            });
    PaymentServiceImpl service = service(gateway, orders);
    PaymentRequest request = new PaymentRequest("order-1", null, "CARD", null, null, "checkout");

    try (var executor = Executors.newFixedThreadPool(2)) {
      var first = executor.submit(() -> service.createPayment(request, userId, "a@b.c", "key-1"));
      var second = executor.submit(() -> service.createPayment(request, userId, "a@b.c", "key-2"));
      assertThat(first.get().getPayment().getId()).isEqualTo(second.get().getPayment().getId());
    }
    String id = payments.findByOrderId("order-1").orElseThrow().getId();
    service.processPayment(id);
    service.processPayment(id);
    service.refundPayment(id, "damaged", new BigDecimal("4.00"), "refund-1");
    service.refundPayment(id, "damaged", new BigDecimal("4.00"), "refund-1");
    assertThatThrownBy(() -> service.refundPayment(id, "x", new BigDecimal("0.001"), "refund-2"))
        .hasMessageContaining("two decimal places");

    verify(gateway, times(1)).createIntent(any());
    verify(gateway, times(1)).confirm(any());
    verify(gateway, times(1)).refund(any(), any(), any(), any());
    Payment stored = payments.findById(id).orElseThrow();
    assertThat(stored.getStatus()).isEqualTo(PaymentStatus.PARTIALLY_REFUNDED);
    assertThat(stored.getRefundedAmount()).isEqualByComparingTo("4.00");
    assertThat(outbox.findAll(Sort.by("transitionSequence")))
        .extracting(PaymentOutboxEvent::getEventType)
        .containsExactly("INITIATED", "PROCESSING", "COMPLETED", "PARTIALLY_REFUNDED");
    assertThat(activity.before(null))
        .extracting(Activity::actor, Activity::action, Activity::subject, Activity::details)
        .containsExactly(tuple("Shop", "Refund started", "ORD-1", "₹4.00: damaged"));
  }

  @Test
  void aRefundThatNeedsASecondTryLeavesOneEntryOfThePersonWhoAskedForIt() {
    String id =
        payments
            .save(
                Payment.builder()
                    .paymentReference("PAY-2")
                    .orderId("order-2")
                    .userId(UUID.randomUUID())
                    .status(PaymentStatus.COMPLETED)
                    .paymentMethod("CARD")
                    .amount(BigDecimal.TEN)
                    .currency("INR")
                    .createdAt(LocalDateTime.now())
                    .updatedAt(LocalDateTime.now())
                    .build())
            .getId();
    PaymentGateway gateway = mock(PaymentGateway.class);
    doThrow(new IllegalStateException("no answer"))
        .doNothing()
        .when(gateway)
        .refund(any(), any(), any(), any());
    PaymentServiceImpl service = service(gateway, mock(OrderClient.class));
    UUID admin = UUID.randomUUID();
    Jwt login =
        Jwt.withTokenValue("token")
            .header("alg", "none")
            .subject(admin.toString())
            .claim("email", "boss@example.com")
            .build();
    SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(login));

    assertThatThrownBy(() -> service.refundPayment(id, null, new BigDecimal("4"), "refund-1"))
        .hasMessage("no answer");
    assertThatThrownBy(() -> service.refundPayment(id, null, new BigDecimal("3"), "refund-2"))
        .hasMessageContaining("Another refund");
    signOut();
    jdbc.update("UPDATE payment_operations SET created_at = created_at - INTERVAL '5 minutes'");
    service.recoverCancelsAndRefunds();

    assertThat(payments.findById(id).orElseThrow().getRefundedAmount()).isEqualByComparingTo("4");
    assertThat(activity.before(null))
        .extracting(Activity::actorId, Activity::actor, Activity::subject, Activity::details)
        .containsExactly(tuple(admin, "boss@example.com", "PAY-2", "₹4.00"));
  }

  private PaymentServiceImpl service(PaymentGateway gateway, OrderClient orders) {
    return new PaymentServiceImpl(
        payments,
        operations,
        receipts,
        outbox,
        gateway,
        new com.project.payment.generated.mapper.PaymentMapperImpl(),
        orders,
        new PaymentOrderValidator(),
        new PaymentTransitionValidator(),
        tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build(),
        activity);
  }

  private KafkaTemplate<String, Object> kafkaTemplate() {
    return new KafkaTemplate<>(
        new DefaultKafkaProducerFactory<>(
            com.project.common.kafka.KafkaProducerProps.defaults(KAFKA.getBootstrapServers())));
  }

  private KafkaConsumer<String, String> consumer() {
    return new KafkaConsumer<>(
        Map.of(
            ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG,
            KAFKA.getBootstrapServers(),
            ConsumerConfig.GROUP_ID_CONFIG,
            "payment-proof-" + UUID.randomUUID(),
            ConsumerConfig.AUTO_OFFSET_RESET_CONFIG,
            "earliest",
            ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG,
            StringDeserializer.class,
            ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG,
            StringDeserializer.class));
  }
}
