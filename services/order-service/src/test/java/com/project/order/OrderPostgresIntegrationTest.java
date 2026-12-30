package com.project.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.common.exception.ForbiddenOperationException;
import com.project.common.exception.ResourceNotFoundException;
import com.project.order.application.mapper.OrderMapperImpl;
import com.project.order.application.validator.OrderRequestValidator;
import com.project.order.client.CouponClient;
import com.project.order.client.InventoryClient;
import com.project.order.client.ProductClient;
import com.project.order.config.ActivityConfig;
import com.project.order.exception.OrderValidationException;
import com.project.order.generated.integration.inventory.model.StockReservationRequest;
import com.project.order.generated.integration.product.model.ProductResponse;
import com.project.order.generated.model.OrderItemRequest;
import com.project.order.generated.model.OrderRequest;
import com.project.order.generated.model.OrderResponse;
import com.project.order.generated.model.OrderStatusUpdateRequest;
import com.project.order.generated.model.ShippingAddressRequest;
import com.project.order.kafka.OrderEventPublisher;
import com.project.order.model.Order;
import com.project.order.model.OrderStatus;
import com.project.order.model.OutboxEvent;
import com.project.order.model.PaymentStatus;
import com.project.order.model.SagaState;
import com.project.order.repository.OrderRepository;
import com.project.order.service.impl.OrderServiceImpl;
import com.project.order.service.impl.OutboxEventRelay;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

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
class OrderPostgresIntegrationTest {

  @Container
  static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
  }

  @Autowired private OrderRepository orders;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private ActivityLog activity;

  private final ProductClient products = mock(ProductClient.class);
  private final InventoryClient inventory = mock(InventoryClient.class);
  private final OrderEventPublisher publisher = mock(OrderEventPublisher.class);
  private final UUID userId = UUID.randomUUID();
  private OrderServiceImpl service;

  @BeforeEach
  void setUp() {
    orders.deleteAll();
    jdbc.update("DELETE FROM order_activity");
    when(products.getProduct(any())).thenAnswer(call -> product(call.getArgument(0)));
    service = service(orders);
  }

  private OrderServiceImpl service(OrderRepository repository) {
    return new OrderServiceImpl(
        repository,
        products,
        inventory,
        mock(CouponClient.class),
        new OrderMapperImpl(),
        new OrderRequestValidator(),
        tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build(),
        activity);
  }

  @Test
  void twoCheckoutsWithOneKeyCreateOneOrder() throws Exception {
    CyclicBarrier bothPassedTheFirstLookup = new CyclicBarrier(2);
    when(products.getProduct("product-1"))
        .thenAnswer(
            call -> {
              bothPassedTheFirstLookup.await(5, TimeUnit.SECONDS);
              return product("product-1");
            });

    try (var workers = Executors.newFixedThreadPool(2)) {
      var first = workers.submit(() -> checkout("checkout-1", "product-1"));
      var second = workers.submit(() -> checkout("checkout-1", "product-1"));

      assertThat(second.get(10, TimeUnit.SECONDS).getId())
          .isEqualTo(first.get(10, TimeUnit.SECONDS).getId());
    }
    assertThat(orders.count()).isEqualTo(1);
  }

  @Test
  void missingKeysAndOtherCustomersStayIndependent() {
    checkout(null, "product-1");
    checkout(null, "product-1");
    checkout("checkout-2", "product-1");
    service.createOrder(request("product-1"), UUID.randomUUID(), "b@example.com", "checkout-2");

    assertThat(orders.count()).isEqualTo(4);
  }

  @Test
  void checkoutAndPaymentKeepEveryPartOfTheOrder() {
    String id = checkout("checkout-3", "product-b", "product-a").getId();

    service.onPaymentResult(id, "payment-1", PaymentStatus.COMPLETED);

    Order saved = orders.findById(id).orElseThrow();
    assertThat(saved.getStatus()).isEqualTo(OrderStatus.CONFIRMED);
    assertThat(saved.getPaidAt()).isNotNull();
    assertThat(saved.getItems()).extracting("productId").containsExactly("product-b", "product-a");
    assertThat(saved.getShippingAddress().getCity()).isEqualTo("Mumbai");
    assertThat(saved.getBillingAddress()).isNull();
    assertThat(saved.getSagaState().getStage()).isEqualTo(SagaState.Stage.COMPLETED);
    assertThat(saved.getSagaState().getOperations())
        .hasSize(2)
        .allMatch(step -> step.getStatus() == SagaState.OperationStatus.COMPLETED);
    assertThat(saved.getOutboxEvents())
        .extracting(OutboxEvent::getEventType)
        .containsExactly("CREATED", "PAYMENT_COMPLETED");
    assertThat(jdbc.queryForObject("SELECT count(*) FROM order_items", Integer.class)).isEqualTo(2);
    assertThat(service.getUserOrders(userId, PageRequest.of(0, 1)).getContent())
        .singleElement()
        .satisfies(order -> assertThat(order.getItems()).hasSize(2));
  }

  @Test
  void paidOrdersGetTheNextInvoiceNumberOfTheirYear() {
    jdbc.update("DELETE FROM invoice_counters");
    String first = checkout("invoice-1", "product-a").getId();
    String unpaid = checkout("invoice-2", "product-a").getId();
    String second = checkout("invoice-3", "product-a").getId();
    service.onPaymentResult(first, "payment-1", PaymentStatus.COMPLETED);
    service.onPaymentResult(second, "payment-2", PaymentStatus.COMPLETED);
    service.onPaymentResult(first, "payment-1", PaymentStatus.REFUNDED);

    int year = java.time.Year.now(java.time.ZoneId.of("Asia/Kolkata")).getValue();
    assertThat(service.getOrder(first).getInvoiceNumber()).isEqualTo("INV-" + year + "-000001");
    assertThat(service.getOrder(second).getInvoiceNumber()).isEqualTo("INV-" + year + "-000002");
    assertThat(service.getOrder(unpaid).getInvoiceNumber()).isNull();

    // 31 December 19:00 UTC is already the new year in India, and 999999 is not the end.
    jdbc.update("INSERT INTO invoice_counters VALUES (2031, 999999)");
    jdbc.update("UPDATE orders SET paid_at = '2030-12-31 19:00:00' WHERE id = ?", unpaid);
    assertThat(service.getOrder(unpaid).getInvoiceNumber()).isEqualTo("INV-2031-1000000");
  }

  @Test
  void salesCountPaidUnitsOnTheDayTheyWereOrdered() {
    service.onPaymentResult(
        checkout("sale-1", "product-a", "product-b").getId(), "payment-1", PaymentStatus.COMPLETED);
    jdbc.update("UPDATE orders SET created_at = created_at - INTERVAL '2 days'");
    service.onPaymentResult(
        checkout("sale-2", "product-a").getId(), "payment-2", PaymentStatus.COMPLETED);
    checkout("unpaid", "product-a");
    long units = orders.findAll().get(0).getItems().get(0).getQuantity();

    assertThat(service.getProductSales(3))
        .extracting("productId", "sold", "daily")
        .containsExactly(
            tuple("product-a", 2 * units, List.of(units, 0L, units)),
            tuple("product-b", units, List.of(units, 0L, 0L)));
    assertThat(service.getProductSales(2)).extracting("sold").containsExactly(units);

    var revenue = service.getRevenue(3);
    assertThat(revenue).extracting("orders").containsExactly(1L, 0L, 1L);
    assertThat(revenue.get(1).getRevenue()).isZero();
    assertThat(service.getCustomerTotals())
        .singleElement()
        .satisfies(
            customer -> {
              assertThat(customer.getUserId()).isEqualTo(userId);
              assertThat(customer.getOrders()).isEqualTo(2);
              assertThat(customer.getSpent())
                  .isPositive()
                  .isEqualByComparingTo(
                      revenue.get(0).getRevenue().add(revenue.get(2).getRevenue()));
              assertThat(customer.getLastOrderAt().toLocalDate())
                  .isEqualTo(revenue.get(2).getDay());
            });
  }

  @Test
  void returnsGiveBackThePaidPriceOfEachItemOnce() {
    // 3 x 10.00 + 5.40 tax + delivery - 1.00 coupon: 34.40 for the items, 11.47 or 11.46 each
    String id = checkout("return-1", "product-a", "product-b", "product-c").getId();
    service.onPaymentResult(id, "payment-1", PaymentStatus.COMPLETED);
    jdbc.update("UPDATE orders SET discount_amount = 1, total_amount = total_amount - 1");
    refused(() -> service.requestReturn(id, "product-a", userId, "Too big"), "7 days"); // not sent
    jdbc.update("UPDATE orders SET status = 'DELIVERED', delivered_at = now() - INTERVAL '8 days'");
    refused(() -> service.requestReturn(id, "product-a", userId, "Too big"), "7 days"); // too late
    jdbc.update("UPDATE orders SET delivered_at = now() AT TIME ZONE 'UTC' - INTERVAL '6 days'");
    assertThatThrownBy(() -> service.requestReturn(id, "product-a", UUID.randomUUID(), "Mine"))
        .isInstanceOf(ForbiddenOperationException.class);
    refused(() -> service.answerReturn(id, "product-a", true, null), "No return waits");

    BigDecimal sum = BigDecimal.ZERO;
    for (String product : List.of("product-a", "product-b", "product-c")) {
      service.requestReturn(id, product, userId, "Too big");
    }
    refused(() -> service.requestReturn(id, "product-a", userId, "Again"), "already asked");
    for (var item : service.getOrder(id).getItems()) sum = sum.add(item.getRefundAmount());
    assertThat(sum).isEqualByComparingTo("34.40");

    refused(() -> service.answerReturn(id, "product-b", false, " "), "why");
    service.answerReturn(id, "product-b", false, "It was worn");
    service.answerReturn(id, "product-a", true, null);
    refused(() -> service.answerReturn(id, "product-a", true, null), "No return waits");

    Order saved = orders.findById(id).orElseThrow();
    assertThat(saved.getStatus()).isEqualTo(OrderStatus.DELIVERED);
    assertThat(saved.getRefundedAmount()).isEqualByComparingTo("11.47");
    assertThat(saved.getItems())
        .extracting(item -> item.getReturnStatus().name(), item -> item.getReturnAnswer())
        .containsExactly(
            tuple("APPROVED", null), tuple("REJECTED", "It was worn"), tuple("REQUESTED", null));
    assertThat(saved.getOutboxEvents())
        .extracting(OutboxEvent::getEventType)
        .containsExactly("CREATED", "PAYMENT_COMPLETED", "RETURN_REJECTED", "RETURN_APPROVED");
    assertThat(saved.getOutboxEvents().get(3).getPayload())
        .contains(
            "\"type\":\"RETURN_APPROVED\"",
            "\"returnedProductId\":\"product-a\"",
            "\"refundAmount\":11.47");

    assertThat(activity.before(null))
        .extracting(Activity::actor, Activity::action, Activity::subject, Activity::details)
        .containsExactly(
            tuple("Shop", "Return approved", saved.getOrderNumber(), "Product, ₹11.47"),
            tuple("Shop", "Return refused", saved.getOrderNumber(), "Product: It was worn"));

    // The reports leave out what came back.
    assertThat(service.getProductSales(1))
        .extracting("productId")
        .containsExactly("product-b", "product-c");
    BigDecimal kept = saved.getTotalAmount().subtract(new BigDecimal("11.47"));
    assertThat(service.getRevenue(1).get(0).getRevenue()).isEqualByComparingTo(kept);
    assertThat(service.getCustomerTotals().get(0).getSpent()).isEqualByComparingTo(kept);
  }

  @Test
  void anAnswerThatIsSavedAtTheSecondTryLeavesOneEntry() {
    String id = checkout("return-busy", "product-a").getId();
    service.onPaymentResult(id, "payment-1", PaymentStatus.COMPLETED);
    jdbc.update("UPDATE orders SET status = 'DELIVERED', delivered_at = now()");
    service.requestReturn(id, "product-a", userId, "Too big");
    OrderRepository busy = mock(OrderRepository.class, delegatesTo(orders));
    doAnswer(
            call -> {
              jdbc.update("UPDATE orders SET version = version + 1 WHERE id = ?", id);
              return orders.save(call.getArgument(0));
            })
        .doAnswer(call -> orders.save(call.getArgument(0)))
        .when(busy)
        .save(any());

    service(busy).answerReturn(id, "product-a", true, null);

    verify(busy, times(2)).save(any());
    assertThat(activity.before(null)).hasSize(1);
  }

  @Test
  void sellersSeeOnlyTheirOwnItemsAndNeverBuyThem() {
    UUID seller = UUID.randomUUID();
    UUID other = UUID.randomUUID();
    when(products.getProduct(any()))
        .thenAnswer(
            call -> {
              String id = call.getArgument(0);
              return product(id).sellerId(id.startsWith("mine") ? seller : other);
            });
    String shared = checkout("seller-1", "mine-1", "theirs-1", "mine-2").getId();
    String cancelled = checkout("seller-2", "theirs-1").getId();
    String old = checkout("seller-3", "mine-1").getId();
    checkout("seller-4", "mine-1", "theirs-1"); // never paid
    for (String id : List.of(shared, cancelled, old)) {
      service.onPaymentResult(id, "payment-" + id, PaymentStatus.COMPLETED);
    }
    service.cancelOrder(cancelled, userId, false);
    jdbc.update( // an order from before sellers were stored
        "UPDATE order_items SET seller_id = NULL WHERE order_id = ?", old);

    var seen = service.getSellerOrders(seller, PageRequest.of(0, 20));

    assertThat(seen.getTotalElements()).isEqualTo(1);
    assertThat(seen.getContent())
        .singleElement()
        .satisfies(
            order -> {
              assertThat(order.getId()).isEqualTo(shared);
              assertThat(order.getItems())
                  .extracting("productId")
                  .containsExactly("mine-1", "mine-2");
              assertThat(order.getShippingAddress().getCity()).isEqualTo("Mumbai");
            });
    assertThat(service.getSellerOrders(other, PageRequest.of(0, 1)).getTotalElements())
        .isEqualTo(2);
    for (String ended : List.of("CANCELLED", "REFUNDED")) {
      jdbc.update("UPDATE orders SET status = ? WHERE id = ?", ended, cancelled);
      assertThat(service.getSellerOrders(other, PageRequest.of(0, 20)).getContent())
          .extracting(order -> order.getId(), order -> order.getShippingAddress() == null)
          .containsExactlyInAnyOrder(tuple(shared, false), tuple(cancelled, true));
    }

    long before = orders.count();
    refused(
        () -> service.createOrder(request("theirs-1", "mine-1"), seller, "s@example.com", null),
        "your own product");
    assertThat(orders.count()).isEqualTo(before);
  }

  @Test
  void theReturnsListHasOpenReturnsFirstAndNoOtherOrders() {
    String answered = delivered("list-1");
    String open = delivered("list-2");
    delivered("list-3");
    service.requestReturn(open, "product-a", userId, "Too big");
    service.requestReturn(answered, "product-a", userId, "Too big");
    service.answerReturn(answered, "product-a", false, "It was worn");

    var first = service.getReturns(PageRequest.of(0, 1));

    assertThat(first.getTotalElements()).isEqualTo(2);
    assertThat(first.getContent()).extracting("id").containsExactly(open);
    assertThat(service.getReturns(PageRequest.of(1, 1)).getContent())
        .extracting("id")
        .containsExactly(answered);
  }

  @Test
  void trackingIsStoredWithTheOrder() {
    String id = checkout("tracking-1", "product-a").getId();
    service.onPaymentResult(id, "payment-1", PaymentStatus.COMPLETED);
    service.updateOrderStatus(
        id,
        new OrderStatusUpdateRequest()
            .status(OrderStatusUpdateRequest.StatusEnum.SHIPPED)
            .courier("Blue Dart")
            .trackingNumber("BD12345678"));

    var stored = service.getOrder(id);
    assertThat(stored.getCourier()).isEqualTo("Blue Dart");
    assertThat(stored.getTrackingNumber()).isEqualTo("BD12345678");
  }

  private String delivered(String key) {
    String id = checkout(key, "product-a").getId();
    service.onPaymentResult(id, "payment-" + key, PaymentStatus.COMPLETED);
    service.updateOrderStatus(
        id, new OrderStatusUpdateRequest().status(OrderStatusUpdateRequest.StatusEnum.DELIVERED));
    return id;
  }

  @Test
  void returnsThatCannotBeRefundedAreRefusedAtOnce() {
    String id = checkout("return-2", "product-a", "product-b").getId();
    jdbc.update("UPDATE orders SET status = 'DELIVERED', delivered_at = NULL");
    refused(() -> service.requestReturn(id, "product-a", userId, "Too big"), "7 days");
    jdbc.update("UPDATE orders SET delivered_at = now() AT TIME ZONE 'UTC'");
    refused(() -> service.requestReturn(id, "product-a", userId, "Too big"), "no payment");
    jdbc.update("UPDATE orders SET payment_status = 'PARTIALLY_REFUNDED', shipping_cost = 0");
    assertThatThrownBy(() -> service.requestReturn(id, "product-x", userId, "Too big"))
        .isInstanceOf(ResourceNotFoundException.class);

    // A coupon took nearly everything off: each item cost 0.80.
    jdbc.update("UPDATE orders SET total_amount = 1.60");
    refused(() -> service.requestReturn(id, "product-a", userId, "Too big"), "too little");
    jdbc.update("UPDATE orders SET subtotal = 0");
    refused(() -> service.requestReturn(id, "product-a", userId, "Too big"), "too little");

    // The provider would refuse a refund that leaves 0.50.
    jdbc.update("UPDATE orders SET subtotal = 20, total_amount = 23.60");
    service.requestReturn(id, "product-a", userId, "Too big");
    jdbc.update("UPDATE orders SET total_amount = 12.30");
    refused(() -> service.answerReturn(id, "product-a", false, null), "why");
    refused(() -> service.answerReturn(id, "product-a", true, null), "at least 1.00");
    jdbc.update("UPDATE orders SET total_amount = 11.80"); // nothing left is fine
    service.answerReturn(id, "product-a", true, null);

    assertThat(orders.findById(id).orElseThrow().getRefundedAmount()).isEqualByComparingTo("11.80");
  }

  private static void refused(
      org.assertj.core.api.ThrowableAssert.ThrowingCallable call, String why) {
    assertThatThrownBy(call).isInstanceOf(OrderValidationException.class).hasMessageContaining(why);
  }

  @Test
  void aStaleWriteIsRejectedEvenWhenOnlyAnEventChanged() {
    String id = checkout("checkout-4", "product-1").getId();
    Order first = orders.findById(id).orElseThrow();
    Order second = orders.findById(id).orElseThrow();

    first.getOutboxEvents().get(0).setLeaseToken("worker-1");
    orders.save(first);
    second.getOutboxEvents().get(0).setLeaseToken("worker-2");

    assertThatThrownBy(() -> orders.save(second))
        .isInstanceOf(OptimisticLockingFailureException.class);
    assertThat(orders.findById(id).orElseThrow().getOutboxEvents().get(0).getLeaseToken())
        .isEqualTo("worker-1");
  }

  @Test
  void aStaleWriteIsRejectedEvenWhenOnlyACheckoutStepChanged() {
    String id = checkout("checkout-5", "product-1").getId();
    Order first = orders.findById(id).orElseThrow();
    Order second = orders.findById(id).orElseThrow();

    first.getSagaState().getOperations().get(0).setLeaseToken("worker-1");
    orders.save(first);
    second.getSagaState().getOperations().get(0).setLeaseToken("worker-2");

    assertThatThrownBy(() -> orders.save(second))
        .isInstanceOf(OptimisticLockingFailureException.class);
  }

  @Test
  void recoveryFindsAndFinishesAnInterruptedCheckout() {
    String id = checkout("checkout-6", "product-1").getId();
    jdbc.update(
        "UPDATE orders SET saga_stage = 'RESERVING', saga_next_attempt_at = TIMESTAMP '2000-01-01 00:00:00'");
    jdbc.update("DELETE FROM order_outbox");

    service.recoverOrders();

    Order saved = orders.findById(id).orElseThrow();
    assertThat(saved.getSagaState().getStage()).isEqualTo(SagaState.Stage.COMPLETED);
    assertThat(saved.getOutboxEvents()).hasSize(1);
  }

  @Test
  void aFailedCheckoutIsCancelledReleasedAndCanBeTriedAgain() {
    when(inventory.reserve(org.mockito.ArgumentMatchers.eq("product-b"), any()))
        .thenThrow(new IllegalStateException("inventory is down"))
        .thenReturn(null);
    assertThatThrownBy(() -> checkout("checkout-7", "product-a", "product-b", "product-c"))
        .isInstanceOf(OrderValidationException.class);
    Order failed = orders.findAll().get(0);
    assertThat(failed.getStatus()).isEqualTo(OrderStatus.CANCELLED);

    String retried = checkout("checkout-7", "product-a", "product-b", "product-c").getId();
    assertThat(retried).isNotEqualTo(failed.getId());

    when(inventory.release(any(), any()))
        .thenThrow(new IllegalStateException("inventory is still down"))
        .thenReturn(null);
    for (int attempt = 0; attempt < 2; attempt++) {
      jdbc.update("UPDATE orders SET saga_next_attempt_at = TIMESTAMP '2000-01-01 00:00:00'");
      service.recoverOrders();
    }

    var command = new StockReservationRequest(1, failed.getId());
    verify(inventory, times(2)).release("product-a", command);
    verify(inventory).release("product-b", command);
    verify(inventory, never()).release("product-c", command);
    Order released = orders.findById(failed.getId()).orElseThrow();
    assertThat(released.getSagaState().getStage()).isEqualTo(SagaState.Stage.COMPLETED);
    assertThat(released.getStatus()).isEqualTo(OrderStatus.CANCELLED);
    assertThat(released.getOutboxEvents()).isEmpty();
    assertThat(orders.findById(retried).orElseThrow().getStatus()).isEqualTo(OrderStatus.PENDING);
  }

  @Test
  void onlyUnpaidOrdersAreCancelledAfterThirtyMinutes() {
    String old = checkout("checkout-old", "product-1").getId();
    String paid = checkout("checkout-paid", "product-1").getId();
    service.onPaymentResult(paid, "payment-1", PaymentStatus.COMPLETED);
    jdbc.update("UPDATE orders SET created_at = created_at - INTERVAL '31 minutes'");
    String recent = checkout("checkout-new", "product-1").getId();

    service.cancelUnpaidOrders();
    service.cancelUnpaidOrders();

    Order expired = orders.findById(old).orElseThrow();
    assertThat(expired.getStatus()).isEqualTo(OrderStatus.CANCELLED);
    assertThat(expired.getOutboxEvents())
        .extracting(OutboxEvent::getEventType)
        .containsExactly("CREATED", "CANCELLED");
    verify(inventory).release("product-1", new StockReservationRequest(1, old));
    assertThat(orders.findById(paid).orElseThrow().getStatus()).isEqualTo(OrderStatus.CONFIRMED);
    assertThat(orders.findById(recent).orElseThrow().getStatus()).isEqualTo(OrderStatus.PENDING);
  }

  @Test
  void aCancelledPaidOrderGivesItsStockBackLaterWhenInventoryIsDown() {
    String id = checkout("checkout-c", "product-1").getId();
    service.onPaymentResult(id, "payment-1", PaymentStatus.COMPLETED);
    when(inventory.release(any(), any()))
        .thenThrow(new IllegalStateException("inventory is down"))
        .thenReturn(null);

    service.cancelOrder(id, userId, false);
    service.cancelOrder(id, userId, false);
    jdbc.update("UPDATE orders SET saga_next_attempt_at = TIMESTAMP '2000-01-01 00:00:00'");
    service.recoverOrders();
    service.onPaymentResult(id, "payment-1", PaymentStatus.REFUNDED);

    verify(inventory, times(2)).release("product-1", new StockReservationRequest(1, id));
    Order saved = orders.findById(id).orElseThrow();
    assertThat(saved.getStatus()).isEqualTo(OrderStatus.CANCELLED);
    assertThat(saved.getPaymentStatus()).isEqualTo(PaymentStatus.REFUNDED);
    assertThat(saved.getSagaState().getStage()).isEqualTo(SagaState.Stage.COMPLETED);
    assertThat(saved.getOutboxEvents())
        .extracting(OutboxEvent::getEventType)
        .containsExactly("CREATED", "PAYMENT_COMPLETED", "CANCELLED");
  }

  @Test
  void aPaymentForACancelledOrderAsksForItsRefundOnce() {
    String id = checkout("checkout-late", "product-1").getId();
    service.cancelOrder(id, userId, false);
    service.onPaymentResult(id, "payment-1", PaymentStatus.FAILED); // the payment was cancelled

    service.onPaymentResult(id, "payment-1", PaymentStatus.COMPLETED);
    service.onPaymentResult(id, "payment-1", PaymentStatus.REFUNDED);
    service.onPaymentResult(id, "payment-1", PaymentStatus.COMPLETED); // Kafka sends it again

    Order saved = orders.findById(id).orElseThrow();
    assertThat(saved.getStatus()).isEqualTo(OrderStatus.CANCELLED);
    assertThat(saved.getPaymentStatus()).isEqualTo(PaymentStatus.REFUNDED);
    assertThat(saved.getOutboxEvents())
        .extracting(OutboxEvent::getEventType)
        .containsExactly("CREATED", "CANCELLED", "CANCELLED");
    verify(inventory, never()).commit(any(), any());
  }

  @Test
  void theRelaySendsEventsOnceAndInOrder() {
    when(publisher.publish(any())).thenReturn(CompletableFuture.completedFuture(null));
    String id = checkout("checkout-7", "product-1").getId();
    service.onPaymentResult(id, "payment-1", PaymentStatus.COMPLETED);
    OutboxEventRelay relay = new OutboxEventRelay(orders, publisher);

    relay.relayEvents();
    assertThat(orders.findById(id).orElseThrow().getOutboxEvents())
        .extracting(OutboxEvent::getStatus)
        .containsExactly("PROCESSED", "PENDING");
    relay.relayEvents();
    relay.relayEvents();

    assertThat(orders.findOrdersWithPendingEvents("PENDING")).isEmpty();
    verify(publisher, org.mockito.Mockito.times(2)).publish(any());
  }

  @Test
  void theDatabaseRefusesAnEmptyOrderLine() {
    checkout("checkout-8", "product-1");

    assertThatThrownBy(() -> jdbc.update("UPDATE order_items SET quantity = 0"))
        .isInstanceOf(DataIntegrityViolationException.class);
  }

  private OrderResponse checkout(String key, String... productIds) {
    return service.createOrder(request(productIds), userId, "a@example.com", key);
  }

  private static OrderRequest request(String... productIds) {
    return new OrderRequest(
        java.util.Arrays.stream(productIds).map(id -> new OrderItemRequest(id, 1)).toList(),
        null,
        new ShippingAddressRequest("Asha", "555", "1 Main", "Mumbai", "MH", "400050", "IN"),
        null,
        null,
        "CARD");
  }

  private static ProductResponse product(String id) {
    ProductResponse product = new ProductResponse();
    product.setId(id);
    product.setSku("SKU-" + id);
    product.setName("Product");
    product.setPrice(new BigDecimal("10.00"));
    product.setActive(true);
    return product;
  }
}
