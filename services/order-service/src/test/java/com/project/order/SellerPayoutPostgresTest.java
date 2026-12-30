package com.project.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.common.exception.BusinessException;
import com.project.order.application.mapper.OrderMapperImpl;
import com.project.order.application.validator.OrderRequestValidator;
import com.project.order.client.CouponClient;
import com.project.order.client.InventoryClient;
import com.project.order.client.ProductClient;
import com.project.order.config.ActivityConfig;
import com.project.order.generated.integration.product.model.ProductResponse;
import com.project.order.generated.model.OrderItemRequest;
import com.project.order.generated.model.OrderRequest;
import com.project.order.generated.model.SellerBalance;
import com.project.order.generated.model.SellerEarnings;
import com.project.order.generated.model.SellerPayout;
import com.project.order.generated.model.ShippingAddressRequest;
import com.project.order.model.PaymentStatus;
import com.project.order.repository.OrderRepository;
import com.project.order.service.SellerPayoutService;
import com.project.order.service.impl.OrderServiceImpl;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.OffsetDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.stream.Stream;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** Every product costs 10.00, so an item earns 9.00. */
@Testcontainers
@DataJpaTest(
    properties = {
      "spring.cloud.config.enabled=false",
      "spring.jpa.hibernate.ddl-auto=validate",
      "spring.jpa.properties.hibernate.jdbc.time_zone=UTC"
    })
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import({SellerPayoutService.class, ActivityConfig.class})
@Transactional(propagation = Propagation.NOT_SUPPORTED) // every save commits, as in production
class SellerPayoutPostgresTest {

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
  @Autowired private SellerPayoutService payouts;
  @Autowired private ActivityLog activity;

  private final ProductClient products = mock(ProductClient.class);
  private final UUID anna = UUID.randomUUID();
  private final UUID ben = UUID.randomUUID();
  private final UUID admin = UUID.randomUUID();
  private OrderServiceImpl service;

  @BeforeEach
  void setUp() {
    jdbc.update("DELETE FROM seller_payout_items");
    jdbc.update("DELETE FROM seller_payouts");
    jdbc.update("DELETE FROM order_activity");
    orders.deleteAll();
    when(products.getProduct(any())).thenAnswer(call -> product(call.getArgument(0)));
    service =
        new OrderServiceImpl(
            orders,
            products,
            mock(InventoryClient.class),
            mock(CouponClient.class),
            new OrderMapperImpl(),
            new OrderRequestValidator(),
            tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build(),
            activity);
  }

  @AfterEach
  void signOut() {
    SecurityContextHolder.clearContext();
  }

  @Test
  void eachSellerEarnsTheirOwnItemsLessTheShare() {
    checkout("anna-unpaid");
    paid("anna-1");
    delivered(7, "anna-2");
    delivered(9, "anna-3", "ben-1");

    assertThat(money(payouts.earnings(anna))).containsExactly("18.00", "9.00", "0.00");
    assertThat(money(payouts.earnings(ben))).containsExactly("0.00", "9.00", "0.00");
    assertThat(money(payouts.earnings(UUID.randomUUID()))).containsExactly("0.00", "0.00", "0.00");
    assertThat(payouts.overview().getSellers())
        .extracting(SellerBalance::getSellerId)
        .containsExactlyInAnyOrder(anna, ben);
  }

  @Test
  void returnsAndEndedOrdersEarnNothingAndAnOpenReturnWaits() {
    String order = delivered(9, "anna-1", "anna-2", "anna-3", "ben-1");
    returnStatus(order, "anna-1", "APPROVED");
    returnStatus(order, "anna-2", "REQUESTED");
    returnStatus(order, "anna-3", "REJECTED");
    for (String ended : List.of("CANCELLED", "REFUNDED")) {
      jdbc.update("UPDATE orders SET status = ? WHERE id = ?", ended, delivered(9, "anna-4"));
    }
    jdbc.update(
        "UPDATE orders SET payment_status = 'REFUNDED' WHERE id = ?", delivered(9, "anna-5"));

    assertThat(money(payouts.earnings(anna))).containsExactly("9.00", "9.00", "0.00");
    assertThat(money(payouts.earnings(ben))).containsExactly("0.00", "9.00", "0.00");
  }

  @Test
  void aNewShareDoesNotChangeOldItems() {
    String old = delivered(9, "anna-1");
    jdbc.update("UPDATE order_items SET commission_rate = 0.25 WHERE order_id = ?", old);
    delivered(9, "anna-2");

    assertThat(money(payouts.earnings(anna))).containsExactly("0.00", "16.50", "0.00");
  }

  @Test
  void aStartedPayoutKeepsItsAmountWhateverHappensMeanwhile() {
    String order = delivered(20, "anna-1", "anna-2");
    returnStatus(order, "anna-2", "REQUESTED");
    delivered(9, "ben-1");

    SellerPayout started = payouts.start(anna, admin);
    returnStatus(order, "anna-2", "REJECTED"); // payable at once, but not part of this payout
    returnStatus(order, "anna-1", "APPROVED");

    assertThat(started.getAmount()).isEqualByComparingTo("9.00");
    assertThat(payouts.overview().getOpen()).containsExactly(started);
    assertThat(payouts.overview().getPayouts()).isEmpty();
    assertThat(payouts.earnings(anna).getPayouts()).isEmpty();
    assertThat(money(payouts.earnings(anna))).containsExactly("0.00", "18.00", "0.00");

    SellerPayout done = payouts.finish(started.getId(), " UTR-1 ");
    assertThat(done.getAmount()).isEqualByComparingTo("9.00");
    assertThat(done.getCommission()).isEqualByComparingTo("1.00");
    assertThat(done.getItems()).isEqualTo(1);
    assertThat(done.getReference()).isEqualTo("UTR-1");
    assertThat(done.getPaidAt()).isCloseTo(OffsetDateTime.now(), within(1, ChronoUnit.MINUTES));
    assertThat(payouts.earnings(anna).getPayouts()).containsExactly(done);
    assertThat(payouts.overview().getOpen()).isEmpty();
    assertThat(money(payouts.earnings(anna))).containsExactly("0.00", "9.00", "9.00");
    assertThat(money(payouts.earnings(ben))).containsExactly("0.00", "9.00", "0.00");
  }

  @Test
  void aCancelledPayoutIsPayableAgainAndAFinishedOneStays() {
    delivered(9, "anna-1");
    UUID cancelled = payouts.start(anna, admin).getId();
    payouts.cancel(cancelled);
    assertThat(money(payouts.earnings(anna))).containsExactly("0.00", "9.00", "0.00");
    refused(() -> payouts.finish(cancelled, "UTR-1"));

    UUID id = payouts.start(anna, admin).getId();
    SellerPayout done = payouts.finish(id, "UTR-1");
    assertThat(payouts.finish(id, "UTR-1")).isEqualTo(done); // the first answer got lost
    refused(() -> payouts.finish(id, "UTR-2"));
    refused(() -> payouts.cancel(id));
    assertThat(money(payouts.earnings(anna))).containsExactly("0.00", "0.00", "9.00");
  }

  @Test
  void everyChangeOfAPayoutLeavesOneEntry() {
    Jwt login =
        Jwt.withTokenValue("token")
            .header("alg", "none")
            .subject(admin.toString())
            .claim("email", "boss@example.com")
            .build();
    SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(login));
    delivered(9, "anna-1");
    refused(() -> payouts.start(ben, admin)); // nothing to pay
    UUID cancelled = payouts.start(anna, admin).getId();
    payouts.cancel(cancelled);
    refused(() -> payouts.cancel(cancelled));
    UUID id = payouts.start(anna, admin).getId();
    payouts.finish(id, "UTR-1");
    payouts.finish(id, "UTR-1"); // the first answer got lost
    refused(() -> payouts.finish(id, "UTR-2"));

    assertThat(activity.before(null))
        .allSatisfy(
            entry -> {
              assertThat(entry.actorId()).isEqualTo(admin);
              assertThat(entry.actor()).isEqualTo("boss@example.com");
              assertThat(entry.subject()).isEqualTo(anna.toString());
            })
        .extracting(Activity::action, Activity::details)
        .containsExactly(
            tuple("Payout paid", "₹9.00, reference UTR-1"),
            tuple("Payout started", "₹9.00"),
            tuple("Payout cancelled", "₹9.00"),
            tuple("Payout started", "₹9.00"));
  }

  @Test
  void aSellerHasOneOpenPayoutAndNoneWithoutMoney() {
    refused(() -> payouts.start(anna, admin));
    delivered(9, "anna-1");
    payouts.start(anna, admin);
    delivered(9, "anna-2");
    refused(() -> payouts.start(anna, admin));
    assertThat(payouts.overview().getOpen()).hasSize(1);
  }

  @Test
  void ofTwoStartsAtTheSameMomentOnlyOneWorks() throws Exception {
    delivered(9, "anna-1");
    try (var workers = Executors.newFixedThreadPool(2)) {
      var first = workers.submit(this::tryToStart);
      var second = workers.submit(this::tryToStart);
      assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(true, false);
    }
    assertThat(payouts.overview().getOpen()).hasSize(1);
  }

  private boolean tryToStart() {
    try {
      payouts.start(anna, admin);
      return true;
    } catch (BusinessException refused) {
      assertThat(refused.getCode()).isEqualTo("PAYOUT_CHANGED");
      return false;
    }
  }

  private static void refused(ThrowingCallable action) {
    assertThatThrownBy(action).extracting("code").isEqualTo("PAYOUT_CHANGED");
  }

  private String checkout(String... productIds) {
    var request =
        new OrderRequest(
            Arrays.stream(productIds).map(id -> new OrderItemRequest(id, 1)).toList(),
            null,
            new ShippingAddressRequest("Asha", "555", "1 Main", "Mumbai", "MH", "400050", "IN"),
            null,
            null,
            "CARD");
    return service.createOrder(request, UUID.randomUUID(), "a@example.com", null).getId();
  }

  private String paid(String... productIds) {
    String id = checkout(productIds);
    service.onPaymentResult(id, "payment-" + id, PaymentStatus.COMPLETED);
    return id;
  }

  private String delivered(int daysAgo, String... productIds) {
    String id = paid(productIds);
    jdbc.update(
        "UPDATE orders SET status = 'DELIVERED',"
            + " delivered_at = (now() AT TIME ZONE 'UTC') - make_interval(days => ?) WHERE id = ?",
        daysAgo,
        id);
    return id;
  }

  private void returnStatus(String orderId, String productId, String status) {
    jdbc.update(
        "UPDATE order_items SET return_status = ? WHERE order_id = ? AND product_id = ?",
        status,
        orderId,
        productId);
  }

  private static List<String> money(SellerEarnings earned) {
    return Stream.of(earned.getWaiting(), earned.getPayable(), earned.getPaid())
        .map(amount -> amount.setScale(2, RoundingMode.UNNECESSARY).toPlainString())
        .toList();
  }

  private ProductResponse product(String id) {
    ProductResponse product = new ProductResponse();
    product.setId(id);
    product.setSku("SKU-" + id);
    product.setName("Product");
    product.setPrice(new BigDecimal("10.00"));
    product.setActive(true);
    return product.sellerId(id.startsWith("anna") ? anna : ben);
  }
}
