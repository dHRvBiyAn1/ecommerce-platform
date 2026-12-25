package com.project.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.after;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

import com.project.common.constant.Topics;
import com.project.common.event.InventoryEvent;
import com.project.common.event.ProductEvent;
import com.project.common.exception.DuplicateResourceException;
import com.project.common.exception.ForbiddenOperationException;
import com.project.common.exception.ValidationException;
import com.project.inventory.domain.exception.InsufficientStockException;
import com.project.inventory.generated.model.InventoryRequest;
import com.project.inventory.generated.model.InventoryResponse;
import com.project.inventory.repository.InventoryRepository;
import com.project.inventory.repository.StockReservationRepository;
import com.project.inventory.service.InventoryService;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.function.BooleanSupplier;
import java.util.stream.IntStream;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.kafka.KafkaContainer;
import org.testcontainers.postgresql.PostgreSQLContainer;

@Testcontainers
@SpringBootTest(
    properties = {
      "spring.cloud.config.enabled=false",
      "eureka.client.enabled=false",
      "spring.jpa.hibernate.ddl-auto=validate",
      "spring.jpa.open-in-view=false",
      "spring.security.oauth2.resourceserver.jwt.jwk-set-uri=http://localhost/unused"
    })
class InventoryPostgresIntegrationTest {

  @Container
  static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

  @Container static final KafkaContainer KAFKA = new KafkaContainer("apache/kafka-native:3.8.0");

  @Autowired private InventoryService service;
  @Autowired private InventoryRepository items;
  @Autowired private StockReservationRepository reservations;
  @Autowired private JdbcTemplate jdbc;
  @MockitoSpyBean private KafkaTemplate<String, Object> kafka;

  @DynamicPropertySource
  static void containers(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
    registry.add("spring.kafka.bootstrap-servers", KAFKA::getBootstrapServers);
  }

  @BeforeEach
  void reset() {
    items.deleteAll();
    clearInvocations(kafka);
  }

  @Test
  void competingOrdersNeverSellMoreThanTheStock() throws Exception {
    create("product-1", 5);

    long accepted =
        runTogether(
            IntStream.range(0, 20)
                .<Callable<Boolean>>mapToObj(
                    i ->
                        () -> {
                          try {
                            service.reserveStock("product-1", 1, "order-" + i);
                            return true;
                          } catch (InsufficientStockException e) {
                            return false;
                          }
                        })
                .toList());

    assertThat(accepted).isEqualTo(5);
    assertStock("product-1", 5, 5);
    assertThat(reservations.count()).isEqualTo(5);
  }

  @Test
  void repeatedRequestsForOneOrderCountOnce() throws Exception {
    create("product-1", 10);

    runTogether(repeat(() -> service.reserveStock("product-1", 3, "order-1")));
    assertStock("product-1", 10, 3);

    runTogether(repeat(() -> service.commitStock("product-1", 3, "order-1")));
    assertStock("product-1", 7, 0);
    assertThat(reservations.count()).isEqualTo(1);
  }

  @Test
  void releaseReturnsStockOnceAndClosesTheReservation() {
    create("product-1", 10);
    service.reserveStock("product-1", 4, "order-1");

    service.releaseStock("product-1", 4, "order-1");
    service.releaseStock("product-1", 4, "order-1");

    assertStock("product-1", 10, 0);
    assertThatThrownBy(() -> service.commitStock("product-1", 4, "order-1"))
        .isInstanceOf(ValidationException.class)
        .hasMessageContaining("not active");
    assertThatThrownBy(() -> service.reserveStock("product-1", 4, "order-1"))
        .isInstanceOf(ValidationException.class);
  }

  @Test
  void releaseReturnsSoldUnitsOnceWhenAPaidOrderIsCancelled() throws Exception {
    create("product-1", 10);
    service.reserveStock("product-1", 4, "order-1");
    service.commitStock("product-1", 4, "order-1");
    assertStock("product-1", 6, 0);

    assertThatThrownBy(() -> service.releaseStock("product-1", 3, "order-1"))
        .hasMessageContaining("does not match");
    runTogether(repeat(() -> service.releaseStock("product-1", 4, "order-1")));

    assertStock("product-1", 10, 0);
  }

  @Test
  void aReserveCallThatArrivesAfterItsReleaseIsRejected() {
    create("product-1", 10);

    service.releaseStock("product-1", 4, "order-1");

    assertThatThrownBy(() -> service.reserveStock("product-1", 4, "order-1"))
        .isInstanceOf(ValidationException.class);
    assertStock("product-1", 10, 0);
  }

  @Test
  void rejectsUnknownOrMismatchedReservations() {
    create("product-1", 10);
    service.reserveStock("product-1", 4, "order-1");

    assertThatThrownBy(() -> service.commitStock("product-1", 4, "order-2"))
        .hasMessageContaining("No active reservation");
    assertThatThrownBy(() -> service.commitStock("product-1", 3, "order-1"))
        .hasMessageContaining("does not match");
    assertStock("product-1", 10, 4);
  }

  @Test
  void updateCannotDropBelowReservedStock() {
    InventoryResponse item = create("product-1", 10);
    service.reserveStock("product-1", 4, "order-1");

    assertThatThrownBy(
            () -> service.updateInventory(item.getId(), request("product-1", null), null))
        .hasMessageContaining("reserved quantity");
    assertStock("product-1", 10, 4);

    assertThat(service.updateInventory(item.getId(), request("product-1", 4), null).getQuantity())
        .isEqualTo(4);
  }

  @Test
  void databaseRefusesOversoldAndDuplicateStock() {
    create("product-1", 5);

    assertThatThrownBy(() -> jdbc.update("UPDATE inventory_items SET reserved_quantity = 6"))
        .isInstanceOf(DataIntegrityViolationException.class);
    assertThatThrownBy(() -> create("product-1", 1)).isInstanceOf(DuplicateResourceException.class);
  }

  @Test
  void listsOnlyLowStockAndAnswersAvailability() {
    create("low", 3);
    create("healthy", 50);
    service.addStock("healthy", 5, null);

    assertThat(service.getLowStockItems(null))
        .extracting(InventoryResponse::getProductId)
        .containsExactly("low");
    assertThat(service.isInStock("healthy", 55)).isTrue();
    assertThat(service.isInStock("healthy", 56)).isFalse();
    assertThat(service.isInStock("missing", 1)).isFalse();
  }

  @Test
  void eventsAreSentOnlyForCommittedChanges() {
    create("product-1", 2);
    clearInvocations(kafka);

    assertThatThrownBy(() -> service.reserveStock("product-1", 3, "order-1"))
        .isInstanceOf(InsufficientStockException.class);
    verify(kafka, never()).send(any(), any(), any(InventoryEvent.class));

    service.reserveStock("product-1", 2, "order-1");
    verify(kafka).send(eq(Topics.INVENTORY_EVENTS), eq("product-1"), any(InventoryEvent.class));
  }

  @Test
  void aNewProductGetsItsStockRecordOnce() {
    ProductEvent created =
        ProductEvent.productEventBuilder()
            .type(ProductEvent.Type.CREATED)
            .productId("new-product")
            .sku("SKU-new-product")
            .stockQuantity(8)
            .build();

    kafka.send(Topics.PRODUCT_EVENTS, "new-product", created);
    kafka.send(Topics.PRODUCT_EVENTS, "new-product", created);

    verify(kafka, timeout(Duration.ofSeconds(30).toMillis()))
        .send(eq(Topics.INVENTORY_EVENTS), eq("new-product"), any(InventoryEvent.class));
    verify(kafka, after(1_000).times(1))
        .send(eq(Topics.INVENTORY_EVENTS), eq("new-product"), any(InventoryEvent.class));
    assertStock("new-product", 8, 0);
  }

  @Test
  void sellersOnlySeeAndChangeStockOfTheirOwnProducts() {
    UUID owner = UUID.randomUUID();
    UUID other = UUID.randomUUID();
    InventoryResponse item = create("mine", 3);
    create("unlinked", 3);

    kafka.send(Topics.PRODUCT_EVENTS, "mine", productEvent(ProductEvent.Type.UPDATED, owner, 0));
    await(() -> service.getAllInventory(owner, Pageable.ofSize(10)).getTotalElements() == 1);
    assertStock("mine", 3, 0);

    assertThatThrownBy(() -> service.addStock("mine", 1, other))
        .isInstanceOf(ForbiddenOperationException.class);
    assertThatThrownBy(() -> service.updateInventory(item.getId(), request("mine", 9), other))
        .isInstanceOf(ForbiddenOperationException.class);
    assertThatThrownBy(() -> service.addStock("unlinked", 1, owner))
        .isInstanceOf(ForbiddenOperationException.class);
    assertThatThrownBy(() -> service.getByProductId("mine", other))
        .isInstanceOf(ForbiddenOperationException.class);
    assertThatThrownBy(() -> service.getByProductId("unlinked", owner))
        .isInstanceOf(ForbiddenOperationException.class);
    assertThat(service.getByProductId("mine", owner).getQuantity()).isEqualTo(3);
    assertThat(service.getAllInventory(other, Pageable.ofSize(10))).isEmpty();
    assertThat(service.getLowStockItems(other)).isEmpty();
    assertThat(service.getLowStockItems(owner)).hasSize(1);
    assertThat(service.addStock("mine", 1, owner).getQuantity()).isEqualTo(4);
  }

  @Test
  void stockSetOnTheProductKeepsReservedUnits() {
    create("mine", 10);
    service.reserveStock("mine", 4, "order-1");

    kafka.send(
        Topics.PRODUCT_EVENTS, "mine", productEvent(ProductEvent.Type.STOCK_CHANGED, null, 2));

    await(() -> service.getByProductId("mine", null).getAvailableQuantity() == 2);
    assertStock("mine", 6, 4);
  }

  private ProductEvent productEvent(ProductEvent.Type type, UUID sellerId, int stock) {
    return ProductEvent.productEventBuilder()
        .type(type)
        .productId("mine")
        .sellerId(sellerId)
        .stockQuantity(stock)
        .build();
  }

  private void await(BooleanSupplier condition) {
    Awaitility.await().atMost(Duration.ofSeconds(30)).until(condition::getAsBoolean);
  }

  private InventoryResponse create(String productId, int quantity) {
    return service.createInventory(request(productId, quantity));
  }

  private InventoryRequest request(String productId, Integer quantity) {
    return new InventoryRequest().productId(productId).sku("SKU-" + productId).quantity(quantity);
  }

  private void assertStock(String productId, int quantity, int reserved) {
    InventoryResponse stock = service.getByProductId(productId, null);
    assertThat(stock.getQuantity()).isEqualTo(quantity);
    assertThat(stock.getReservedQuantity()).isEqualTo(reserved);
  }

  private List<Callable<Boolean>> repeat(Runnable call) {
    return IntStream.range(0, 8)
        .<Callable<Boolean>>mapToObj(
            i ->
                () -> {
                  call.run();
                  return true;
                })
        .toList();
  }

  private long runTogether(List<Callable<Boolean>> calls) throws Exception {
    long succeeded = 0;
    try (var pool = Executors.newFixedThreadPool(calls.size())) {
      for (var result : pool.invokeAll(calls)) if (result.get()) succeeded++;
    }
    return succeeded;
  }
}
