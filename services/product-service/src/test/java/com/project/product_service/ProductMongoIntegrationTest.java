package com.project.product_service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.Mockito.mock;
import static org.springframework.data.mongodb.core.query.Criteria.where;
import static org.springframework.data.mongodb.core.query.Query.query;

import com.project.common.activity.Activity;
import com.project.common.event.OrderEvent;
import com.project.common.exception.ForbiddenOperationException;
import com.project.common.exception.ResourceNotFoundException;
import com.project.product_service.application.mapper.ProductMapper;
import com.project.product_service.application.validator.CategoryIntegrityValidator;
import com.project.product_service.application.validator.ProductAccessValidator;
import com.project.product_service.generated.model.ProductResponse;
import com.project.product_service.generated.model.ReviewRequest;
import com.project.product_service.generated.model.ReviewTopic;
import com.project.product_service.model.Product;
import com.project.product_service.model.ProductApprovalStatus;
import com.project.product_service.repository.CategoryRepository;
import com.project.product_service.repository.ProductFilter;
import com.project.product_service.repository.ProductRepository;
import com.project.product_service.service.ProductEventPublisher;
import com.project.product_service.service.ProductService;
import com.project.product_service.service.PurchaseService;
import com.project.product_service.service.ReviewService;
import com.project.product_service.service.impl.ProductServiceImpl;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mongodb.MongoDBContainer;

@Testcontainers
@DataMongoTest(properties = "spring.data.mongodb.auto-index-creation=true")
@Import(ProductMongoIntegrationTest.CacheConfiguration.class)
class ProductMongoIntegrationTest {

  @Container static final MongoDBContainer MONGO = new MongoDBContainer("mongo:7.0");

  @Autowired private ProductRepository products;

  @Autowired private com.project.product_service.repository.CategoryRepository categories;

  @Autowired private MongoTemplate template;

  @Autowired private ProductService productService;

  @Autowired private CacheManager cacheManager;

  private Cache productsCache;
  private UUID sellerId;

  @DynamicPropertySource
  static void mongoProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.mongodb.uri", MONGO::getReplicaSetUrl);
  }

  @BeforeEach
  void setUp() {
    products.deleteAll();
    sellerId = UUID.randomUUID();
    productsCache = cacheManager.getCache("products");
  }

  @Test
  void productLifecycleKeepsMongoPublicSearchAndCacheStateConsistent() {
    Product pending = new Product();
    pending.setSku("LIFECYCLE-" + UUID.randomUUID());
    pending.setName("Lifecycle search product");
    pending.setDescription("Mongo lifecycle evidence");
    pending.setCategoryId("category-1");
    pending.setPrice(BigDecimal.TEN);
    pending.setStockQuantity(2);
    pending.setSellerId(sellerId);
    Product saved = products.save(pending);
    String productId = saved.getId();

    Product persisted = products.findById(productId).orElseThrow();
    assertThat(persisted.getCreatedAt()).isNotNull();
    assertThat(persisted.getUpdatedAt()).isNotNull();
    assertThat(
            products.findByActiveTrueAndApprovalStatus(
                ProductApprovalStatus.APPROVED, PageRequest.of(0, 20)))
        .extracting(Product::getId)
        .doesNotContain(productId);
    assertThat(products.searchByText("lifecycle", PageRequest.of(0, 20))).isEmpty();
    assertThatThrownBy(() -> productService.getProduct(productId))
        .isInstanceOf(ResourceNotFoundException.class);

    ProductResponse approved =
        productService.setApprovalStatus(
            productId, ProductApprovalStatus.APPROVED, UUID.randomUUID(), null);

    assertThat(approved.getApprovalStatus())
        .isEqualTo(com.project.product_service.generated.model.ProductApprovalStatus.APPROVED);
    assertThat(approved.getCreatedAt()).isNotNull();
    assertThat(approved.getUpdatedAt()).isNotNull();
    assertThat(
            products.findByActiveTrueAndApprovalStatus(
                ProductApprovalStatus.APPROVED, PageRequest.of(0, 20)))
        .extracting(Product::getId)
        .contains(productId);
    assertThat(products.searchByText("lifecycle", PageRequest.of(0, 20)))
        .extracting(Product::getId)
        .contains(productId);
    assertThat(productService.getProduct(productId).getStockQuantity()).isEqualTo(2);
    assertThat(productsCache.get(productId)).isNotNull();

    productService.updateStock(productId, 7, sellerId, false);

    assertThat(productsCache.get(productId)).isNull();
    assertThat(products.findById(productId).orElseThrow().getStockQuantity()).isEqualTo(7);
    assertThat(products.searchByText("lifecycle", PageRequest.of(0, 20)))
        .singleElement()
        .extracting(Product::getStockQuantity)
        .isEqualTo(7);
    assertThat(productService.getProduct(productId).getStockQuantity()).isEqualTo(7);
  }

  @Test
  void inventoryStockReachesTheShopAndOlderEventsAreIgnored() {
    Product product = new Product();
    product.setSku("STOCK-1");
    product.setName("Desk");
    product.setStockQuantity(0);
    product.setApprovalStatus(ProductApprovalStatus.APPROVED);
    String id = products.save(product).getId();
    assertThat(productService.getProduct(id).getStockQuantity()).isZero();
    Instant now = Instant.now();

    productService.syncStock(id, 8, now);
    assertThat(productService.getProduct(id).getStockQuantity()).isEqualTo(8);

    productService.syncStock(id, 3, now.minusSeconds(1));
    assertThat(productService.getProduct(id).getStockQuantity()).isEqualTo(8);
  }

  @Test
  void filtersWorkTogetherAndEachGroupCountsItsOwnChoices() {
    product("Linen shirt", "cat-1", 3699, Map.of("brand", "Fold", "colours", List.of("Beige")));
    product("Linen tote", "cat-2", 899, Map.of("brand", "Fold", "compareAtPrice", 1200));
    product("Wool throw", "cat-1", 8999, Map.of("brand", "Aurora", "compareAtPrice", 8999));
    Product hidden = product("Linen hidden", "cat-1", 10, Map.of("brand", "Fold"));
    hidden.setActive(false);
    products.save(hidden);

    assertThat(names(filter(null, List.of("cat-1"), List.of("Fold"), null, false)))
        .containsExactly("Linen shirt");
    assertThat(names(filter("linen", null, null, null, false)))
        .containsExactly("Linen tote", "Linen shirt");
    assertThat(names(filter(null, null, null, "4000", false)))
        .containsExactly("Linen tote", "Linen shirt");
    assertThat(names(filter(null, null, null, null, true))).containsExactly("Linen tote");

    var facets = productService.countFacets(filter("linen", List.of("cat-1"), null, null, false));
    assertThat(facets.getCategories())
        .extracting("value", "count")
        .containsExactly(tuple("cat-1", 1), tuple("cat-2", 1));
    assertThat(facets.getBrands()).extracting("value", "count").containsExactly(tuple("Fold", 1));
    assertThat(facets.getColours()).extracting("value").containsExactly("Beige");
    assertThat(facets.getHighestPrice()).isEqualByComparingTo("3699");
  }

  @Test
  void ratingStockDeliveryAndLowestPriceNarrowTheList() {
    Product good = product("Good", "cat-1", 500, Map.of("shipsFast", true));
    good.setRatingAverage(4.5);
    good.setStockQuantity(3);
    products.save(good);
    Product poor = product("Poor", "cat-1", 100, Map.of("shipsFast", false));
    poor.setRatingAverage(2.0);
    poor.setStockQuantity(0);
    products.save(poor);

    var one = BigDecimal.ONE;
    assertThat(names(narrow(null, null, false, false))).containsExactly("Poor", "Good");
    assertThat(names(narrow(new BigDecimal("101"), null, false, false))).containsExactly("Good");
    assertThat(names(narrow(one, new BigDecimal("4"), false, false))).containsExactly("Good");
    assertThat(names(narrow(one, null, true, false))).containsExactly("Good");
    assertThat(names(narrow(one, null, false, true))).containsExactly("Good");
    var nothing = productService.countFacets(filter("nowhere", null, null, null, false));
    assertThat(nothing.getBrands()).isEmpty();
    assertThat(nothing.getHighestPrice()).isNull();
  }

  @Test
  void sampleDetailsAreAddedOnceAndNeverReplaceExistingOnes() {
    categories.deleteAll();
    var samples =
        new com.project.product_service.config.SampleDataInitializer(categories, products);
    samples.run();
    assertThat(products.count()).isZero();

    org.springframework.test.util.ReflectionTestUtils.setField(samples, "seedEnabled", true);
    samples.run();
    assertThat(products.findAll())
        .hasSize(32)
        .allSatisfy(p -> assertThat(p.getAttributes().get("brand")).isNotNull());

    Product edited = products.findById("prod-bag-tote-linen-oat").orElseThrow();
    edited.setAttributes(Map.of("brand", "Mine", "edition", "Small"));
    products.save(edited);
    samples.run();
    assertThat(products.count()).isEqualTo(32);
    assertThat(products.findById(edited.getId()).orElseThrow().getAttributes())
        .isEqualTo(Map.of("brand", "Mine", "edition", "Small", "family", "linen-tote"));
    categories.deleteAll();
  }

  @Test
  void pricesStoredAsTextBecomeNumbers() {
    String id = product("Old lamp", "cat-1", 1, Map.of()).getId();
    template.updateFirst(
        query(where("_id").is(id)),
        new org.springframework.data.mongodb.core.query.Update().set("price", "899"),
        "products");
    ProductFilter upTo1000 = filter(null, null, null, "1000", false);
    assertThat(names(upTo1000)).isEmpty();

    new com.project.product_service.config.PriceRepair(template).run();

    assertThat(names(upTo1000)).containsExactly("Old lamp");
    assertThat(products.findById(id).orElseThrow().getPrice()).isEqualByComparingTo("899");
  }

  @Test
  void savedProductsAreKeptOncePerUserAndHiddenOnesAreLeftOut() {
    var wishlist =
        new com.project.product_service.service.WishlistService(
            template, products, productService, Mappers.getMapper(ProductMapper.class));
    UUID user = UUID.randomUUID();
    Product first = product("First", "cat-1", 1, Map.of());
    Product second = product("Second", "cat-1", 1, Map.of());

    wishlist.add(user, first.getId());
    wishlist.add(user, second.getId());
    wishlist.add(user, first.getId());
    assertThat(wishlist.list(user)).extracting("name").containsExactly("Second", "First");
    assertThat(wishlist.list(UUID.randomUUID())).isEmpty();
    assertThatThrownBy(() -> wishlist.add(user, "unknown"))
        .isInstanceOf(ResourceNotFoundException.class);

    second.setActive(false);
    products.save(second);
    assertThat(wishlist.list(user)).extracting("name").containsExactly("First");
    first.setApprovalStatus(ProductApprovalStatus.PENDING);
    products.save(first);
    assertThat(wishlist.list(user)).as("waiting for approval").isEmpty();
    wishlist.remove(user, first.getId());
    assertThat(wishlist.list(user)).isEmpty();
  }

  @Test
  void theCostPriceIsOnlyInTheViewOfTheSellerAndOfAdministrators() {
    Product lamp = product("Lamp", "cat-1", 100, Map.of());
    lamp.setCostPrice(new BigDecimal("40"));
    lamp.setSellerId(UUID.randomUUID());
    String id = products.save(lamp).getId();

    assertThat(productService.getProduct(id).getCostPrice()).isNull();
    assertThat(productService.getProduct(id, UUID.randomUUID(), false).getCostPrice()).isNull();
    assertThat(names(filter(null, null, null, null, false))).contains("Lamp");
    assertThat(productService.browse(filter(null, null, null, null, false), PageRequest.of(0, 9)))
        .allSatisfy(p -> assertThat(p.getCostPrice()).isNull());
    var byCost = PageRequest.of(0, 9, org.springframework.data.domain.Sort.by("costPrice"));
    assertThatThrownBy(() -> productService.browse(filter(null, null, null, null, false), byCost))
        .isInstanceOf(com.project.common.exception.ValidationException.class);
    assertThat(productService.getProduct(id, lamp.getSellerId(), false).getCostPrice())
        .isEqualByComparingTo("40");
    assertThat(productService.getProduct(id, UUID.randomUUID(), true).getCostPrice())
        .isEqualByComparingTo("40");
  }

  @Test
  void savingAProductKeepsAReviewAndASaleOfTheSameMoment() {
    String id = product("Lamp", "cat-1", 100, Map.of("brand", "Old")).getId();
    Product stale = products.findById(id).orElseThrow();
    Product sold = products.findById(id).orElseThrow();
    sold.setRatingAverage(4.5);
    sold.setRatingCount(2);
    sold.setStockQuantity(3);
    products.save(sold);

    stale.setName("Desk lamp");
    stale.setPrice(new BigDecimal("80.50"));
    stale.setAttributes(Map.of("brand", "New", "colours", List.of("Red")));
    stale.setActive(false);
    products.saveOnly(stale, "name", "price", "attributes");

    Product now = products.findById(id).orElseThrow();
    assertThat(now.getName()).isEqualTo("Desk lamp");
    assertThat(now.getPrice()).isEqualByComparingTo("80.50");
    assertThat(now.getAttributes()).isEqualTo(Map.of("brand", "New", "colours", List.of("Red")));
    assertThat(now.getRatingAverage()).isEqualTo(4.5);
    assertThat(now.getRatingCount()).isEqualTo(2);
    assertThat(now.getStockQuantity()).isEqualTo(3);
    assertThat(now.isActive()).as("a field that was not named").isTrue();
  }

  @Test
  void pricesAndApprovalsLeaveOneEntryEachThatNoLaterSaveRemoves() {
    var category = new com.project.product_service.model.Category();
    category.setName("Lamps " + UUID.randomUUID());
    category.setActive(true);
    String categoryId = categories.save(category).getId();
    String id = product("Lamp", categoryId, 100, Map.of()).getId();
    var request =
        new com.project.product_service.generated.model.ProductRequest()
            .sku("Lamp")
            .name("Lamp")
            .categoryId(categoryId)
            .price(new BigDecimal("100.0"));
    request.setSellerId(sellerId);
    UUID admin = UUID.randomUUID();
    SecurityContextHolder.getContext()
        .setAuthentication(
            new JwtAuthenticationToken(
                Jwt.withTokenValue("token")
                    .header("alg", "none")
                    .subject(admin.toString())
                    .claim("email", "boss@example.com")
                    .build()));
    try {
      productService.updateProduct(id, request, true); // the same price
      productService.updateProduct(id, request.price(new BigDecimal("120")), true);
      for (int i = 0; i < 2; i++) {
        productService.setApprovalStatus(id, ProductApprovalStatus.APPROVED, admin, null);
      }
      for (int i = 0; i < 2; i++) {
        productService.setApprovalStatus(id, ProductApprovalStatus.REJECTED, admin, "Bad photo");
      }
      productService.setApprovalStatus(id, ProductApprovalStatus.REJECTED, admin, "Bad name");
      productService.setApprovalStatus(id, ProductApprovalStatus.APPROVED, admin, null);
      productService.updateStock(id, 7, sellerId, true);
      productService.deleteProduct(id, sellerId, true);
    } finally {
      SecurityContextHolder.clearContext();
    }

    assertThat(products.activityBefore(null))
        .allSatisfy(
            entry -> {
              assertThat(entry.actorId()).isEqualTo(admin);
              assertThat(entry.actor()).isEqualTo("boss@example.com");
              assertThat(entry.subject()).isEqualTo("Lamp");
              assertThat(entry.at()).isCloseTo(Instant.now(), within(1, ChronoUnit.MINUTES));
            })
        .extracting(Activity::action, Activity::details)
        .containsExactly(
            tuple("Product approved", null),
            tuple("Product refused", "Bad name"),
            tuple("Product refused", "Bad photo"),
            tuple("Price changed", "₹100.00 → ₹120.00"));
  }

  @Test
  void entriesAreRightWhenSeveralAdminsActAtTheSameMoment() throws Exception {
    var category = new com.project.product_service.model.Category();
    category.setName("Lamps " + UUID.randomUUID());
    category.setActive(true);
    String categoryId = categories.save(category).getId();
    Product lamp = product("Lamp", categoryId, 100, Map.of());
    lamp.setApprovalStatus(ProductApprovalStatus.PENDING);
    String id = products.save(lamp).getId();

    atTheSameMoment(
        i ->
            productService.setApprovalStatus(
                id, ProductApprovalStatus.APPROVED, UUID.randomUUID(), null));
    assertThat(products.activityBefore(null)).hasSize(1);

    atTheSameMoment(
        i -> {
          var request =
              new com.project.product_service.generated.model.ProductRequest()
                  .sku("Lamp")
                  .name("Lamp")
                  .categoryId(categoryId)
                  .price(new BigDecimal(200 + i));
          request.setSellerId(sellerId);
          productService.updateProduct(id, request, true);
        });
    List<String[]> prices =
        products.activityBefore(null).reversed().stream()
            .skip(1)
            .map(entry -> entry.details().split(" → "))
            .toList();
    assertThat(prices).hasSize(8);
    assertThat(prices.getFirst()[0]).isEqualTo("₹100.00");
    for (int i = 1; i < prices.size(); i++) {
      assertThat(prices.get(i)[0]).as("old price of change " + i).isEqualTo(prices.get(i - 1)[1]);
    }
  }

  @Test
  void anEntryIsOnlyWrittenWhenNobodyChangedTheProductSinceItWasRead() {
    String id = product("Lamp", "cat-1", 100, Map.of()).getId();
    LocalDateTime later = LocalDateTime.now().plusMinutes(1).truncatedTo(ChronoUnit.MILLIS);
    for (LocalDateTime updatedAt : new LocalDateTime[] {null, later}) { // no date, a fast clock
      template.updateFirst(
          Query.query(where("_id").is(id)),
          new Update().set("updatedAt", updatedAt),
          Product.class);
      Product mine = products.findById(id).orElseThrow();
      Product yours = products.findById(id).orElseThrow();
      assertThat(products.saveOnly(mine, Activity.now("Mine", "Lamp", null), "name")).isNotNull();
      assertThat(products.saveOnly(yours, Activity.now("Yours", "Lamp", null), "name")).isNull();
    }
    assertThat(products.activityBefore(null))
        .extracting(Activity::action)
        .containsExactly("Mine", "Mine");
  }

  private static void atTheSameMoment(java.util.function.IntConsumer action) throws Exception {
    var start = new java.util.concurrent.CountDownLatch(1);
    try (var pool = java.util.concurrent.Executors.newFixedThreadPool(8)) {
      var runs = new java.util.ArrayList<java.util.concurrent.Future<?>>();
      for (int i = 0; i < 8; i++) {
        int number = i;
        runs.add(
            pool.submit(
                () -> {
                  start.await();
                  action.accept(number);
                  return null;
                }));
      }
      start.countDown();
      for (var run : runs) run.get();
    }
  }

  @Test
  void olderEntriesOfAllProductsFollowWithoutAGapOrARepeat() {
    List<Product> lamps =
        List.of(product("Lamp", "cat-1", 1, Map.of()), product("Desk", "cat-1", 1, Map.of()));
    for (int i = 0; i < 120; i++) {
      Product lamp = products.findById(lamps.get(i % 2).getId()).orElseThrow();
      products.saveOnly(lamp, Activity.now("Action " + i, "Lamp", null), "name");
    }

    List<String> read = new java.util.ArrayList<>();
    String last = null;
    for (int size : new int[] {50, 50, 20, 0}) {
      List<Activity> page = products.activityBefore(last);
      assertThat(page).hasSize(size);
      page.forEach(entry -> read.add(entry.action()));
      if (size > 0) last = page.getLast().id();
    }
    assertThat(read)
        .containsExactlyElementsOf(
            java.util.stream.IntStream.range(0, 120).mapToObj(i -> "Action " + (119 - i)).toList());
  }

  @Test
  void everyFieldOfTheProductFormIsStored() {
    var category = new com.project.product_service.model.Category();
    category.setName("Lamps " + UUID.randomUUID());
    category.setActive(true);
    String categoryId = categories.save(category).getId();
    Product lamp = product("Lamp", "cat-1", 100, Map.of());
    var request =
        new com.project.product_service.generated.model.ProductRequest()
            .sku("Lamp")
            .name("Desk lamp")
            .description("Warm light")
            .categoryId(categoryId)
            .price(new BigDecimal("80"))
            .costPrice(new BigDecimal("30"))
            .imageUrls(List.of("https://example.com/lamp.jpg"))
            .attributes(Map.of("brand", "New"))
            .sellerId(sellerId);

    productService.updateProduct(lamp.getId(), request, false);

    Product now = products.findById(lamp.getId()).orElseThrow();
    assertThat(now)
        .extracting("name", "description", "categoryId", "imageUrls", "attributes")
        .containsExactly(
            "Desk lamp",
            "Warm light",
            categoryId,
            List.of("https://example.com/lamp.jpg"),
            Map.of("brand", "New"));
    assertThat(now.getPrice()).isEqualByComparingTo("80");
    assertThat(now.getCostPrice()).isEqualByComparingTo("30");
    assertThat(now.getApprovalStatus()).isEqualTo(ProductApprovalStatus.PENDING);
    assertThat(now.getUpdatedAt()).isAfter(lamp.getUpdatedAt());

    productService.setApprovalStatus(
        lamp.getId(), ProductApprovalStatus.REJECTED, sellerId, "Blurry photo");
    productService.updateStock(lamp.getId(), 7, sellerId, false);
    productService.deleteProduct(lamp.getId(), sellerId, false);
    now = products.findById(lamp.getId()).orElseThrow();
    assertThat(now)
        .extracting("approvalStatus", "rejectionReason", "reviewedBy", "stockQuantity", "active")
        .containsExactly(ProductApprovalStatus.REJECTED, "Blurry photo", sellerId, 7, false);
  }

  @Test
  void onlyRealPhotosAreStored() {
    var images = new com.project.product_service.service.ProductImageService(template);
    byte[] png = {(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0};

    String url = images.save(png, UUID.randomUUID());

    var stored = images.get(url.substring("/api/v1/products/images/".length()));
    assertThat(stored.type()).isEqualTo("image/png");
    assertThat(stored.data()).isEqualTo(png);
    byte[] jpeg = {(byte) 0xff, (byte) 0xd8, (byte) 0xff, 0};
    images.save(jpeg, UUID.randomUUID());
    images.save("RIFF1234WEBPVP8 ".getBytes(), UUID.randomUUID());
    assertThat(template.findAll(com.project.product_service.model.ProductImage.class))
        .extracting("type")
        .contains("image/jpeg", "image/webp");
    for (String fake : List.of("<svg onload=alert(1)>", "", "RIFF1234WAVEfmt ")) {
      assertThatThrownBy(() -> images.save(fake.getBytes(), UUID.randomUUID()))
          .isInstanceOf(com.project.common.exception.ValidationException.class);
    }
    assertThatThrownBy(() -> images.get("unknown")).isInstanceOf(ResourceNotFoundException.class);
  }

  @Test
  void onlyBuyersReviewOnceAndTheirVotesAndTotalsAddUp() {
    var purchases = new PurchaseService(template);
    var reviews = new ReviewService(template, productService, purchases);
    String id = product("Lamp", "cat-1", 100, Map.of()).getId();
    UUID ada = UUID.randomUUID();
    UUID bob = UUID.randomUUID();

    purchases.record(order("o-1", OrderEvent.Type.CREATED, ada, id));
    assertThat(purchases.soldLast30Days(id)).isZero();
    purchases.record(order("o-1", OrderEvent.Type.PAYMENT_COMPLETED, ada, id));
    purchases.record(order("o-1", OrderEvent.Type.SHIPPED, ada, id));
    assertThat(purchases.soldLast30Days(id)).isEqualTo(2);
    assertThatThrownBy(() -> reviews.save(id, ada, review(5, true)))
        .isInstanceOf(ForbiddenOperationException.class);
    purchases.record(order("o-1", OrderEvent.Type.DELIVERED, ada, id));
    purchases.record(order("o-2", OrderEvent.Type.DELIVERED, bob, id));

    reviews.save(id, ada, review(1, false));
    String adas = reviews.save(id, ada, review(5, true)).getId();
    reviews.save(id, bob, review(2, false));
    reviews.vote(adas, bob, false);
    reviews.vote(adas, bob, true);
    reviews.vote(adas, bob, true);
    reviews.vote(adas, ada, true);

    var all = reviews.list(id, null, null, "HELPFUL", 5, bob);
    assertThat(all.getCount()).isEqualTo(2);
    assertThat(all.getAverage()).isEqualTo(3.5);
    assertThat(all.getRecommendPercent()).isEqualTo(50);
    assertThat(all.getStars()).containsExactly(0, 1, 0, 0, 1);
    assertThat(all.getMine().getRating()).isEqualTo(2);
    assertThat(all.getCanReview()).isTrue();
    assertThat(all.getContent().getFirst())
        .extracting("id", "helpful", "notHelpful", "myVote")
        .containsExactly(adas, 1, 0, true);
    assertThat(reviews.list(id, 2, null, "NEWEST", 5, null))
        .extracting("matching", "count", "mine", "canReview")
        .containsExactly(1L, 2, null, false);
    assertThat(reviews.list(id, null, ReviewTopic.SIZE, "HELPFUL", 5, null).getMatching()).isZero();
    assertThat(products.findById(id).orElseThrow().getRatingAverage()).isEqualTo(3.5);

    assertThat(reviews.list(id, null, null, "LOWEST", 5, null).getContent())
        .extracting("rating")
        .containsExactly(2, 5);
    reviews.vote(adas, bob, false);
    reviews.report(adas, bob);
    assertThat(reviews.list(id, null, null, "HIGHEST", 1, bob).getContent())
        .singleElement()
        .extracting("rating", "helpful", "notHelpful", "myVote")
        .containsExactly(5, 0, 1, false);
    var newcomer = reviews.list(id, null, null, "HELPFUL", 5, UUID.randomUUID());
    assertThat(newcomer.getMine()).isNull();
    assertThat(newcomer.getCanReview()).isFalse();

    assertThat(reviews.listAll(false, null, 0, 1))
        .satisfies(list -> assertThat(list.getTotal()).isEqualTo(2))
        .satisfies(list -> assertThat(list.getContent()).hasSize(1));
    assertThat(reviews.listAll(false, bob, 0, 50).getContent())
        .extracting("userId", "productName", "reports")
        .containsExactly(tuple(bob, "Lamp", 0));
    assertThat(reviews.listAll(true, null, 0, 50).getContent())
        .extracting("userId", "reports")
        .containsExactly(tuple(ada, 1));
    reviews.clearReports(adas);
    assertThat(reviews.listAll(true, null, 0, 50).getContent()).isEmpty();
    reviews.remove(adas);
    assertThat(products.findById(id).orElseThrow().getRatingAverage()).isEqualTo(2);
    assertThatThrownBy(() -> reviews.remove(adas)).isInstanceOf(ResourceNotFoundException.class);

    reviews.delete(id, bob);
    assertThat(products.findById(id).orElseThrow())
        .extracting("ratingAverage", "ratingCount")
        .containsExactly(null, 0);
    purchases.record(order("o-2", OrderEvent.Type.REFUNDED, bob, id));
    assertThat(purchases.hasReceived(bob, id)).isFalse();
    assertThatThrownBy(() -> reviews.vote("unknown", bob, true))
        .isInstanceOf(ResourceNotFoundException.class);
  }

  @Test
  void optionsAreTheVisibleProductsOfTheSameFamilyAndSeller() {
    Map<String, Object> tote = Map.of("family", "tote");
    Product small = product("Small", "cat-1", 100, tote);
    product("Large", "cat-1", 200, tote);
    Product hidden = product("Hidden", "cat-1", 300, tote);
    hidden.setActive(false);
    products.save(hidden);
    Product foreign = product("Foreign", "cat-1", 50, tote);
    foreign.setSellerId(UUID.randomUUID());
    products.save(foreign);
    Product single = product("Single", "cat-1", 10, Map.of());

    assertThat(productService.getVariants(small.getId()))
        .extracting("name")
        .containsExactly("Small", "Large");
    assertThat(productService.getVariants(single.getId())).isEmpty();
  }

  private static ReviewRequest review(int rating, boolean recommend) {
    return new ReviewRequest()
        .authorName("Ada")
        .rating(rating)
        .title("Title")
        .text("Text")
        .recommend(recommend)
        .topics(java.util.Set.of(ReviewTopic.QUALITY));
  }

  private static OrderEvent order(String id, OrderEvent.Type type, UUID user, String productId) {
    OrderEvent event =
        OrderEvent.orderEventBuilder()
            .orderId(id)
            .type(type)
            .userId(user)
            .items(List.of(OrderEvent.Item.builder().productId(productId).quantity(2).build()))
            .build();
    event.setTimestamp(Instant.now());
    return event;
  }

  private Product product(String name, String category, int price, Map<String, Object> details) {
    Product product = new Product();
    product.setSku(name);
    product.setName(name);
    product.setCategoryId(category);
    product.setSellerId(sellerId);
    product.setPrice(BigDecimal.valueOf(price));
    product.setAttributes(details);
    product.setApprovalStatus(ProductApprovalStatus.APPROVED);
    return products.save(product);
  }

  private static ProductFilter filter(
      String keyword, List<String> categories, List<String> brands, String max, boolean onSale) {
    return ProductFilter.of(
        keyword,
        categories,
        brands,
        null,
        null,
        null,
        null,
        max == null ? null : new BigDecimal(max),
        null,
        null,
        onSale,
        null);
  }

  private static ProductFilter narrow(
      BigDecimal min, BigDecimal rating, boolean inStock, boolean shipsFast) {
    return ProductFilter.of(
        null, null, null, null, null, null, min, null, rating, inStock, null, shipsFast);
  }

  private List<String> names(ProductFilter filter) {
    return productService
        .browse(filter, PageRequest.of(0, 20, Sort.by("price")))
        .map(ProductResponse::getName)
        .getContent();
  }

  @TestConfiguration(proxyBeanMethods = false)
  @EnableCaching
  static class CacheConfiguration {
    @Bean
    ProductServiceImpl productService(ProductRepository products, CategoryRepository categories) {
      return new ProductServiceImpl(
          products,
          mock(ProductEventPublisher.class),
          Mappers.getMapper(ProductMapper.class),
          new ProductAccessValidator(),
          new CategoryIntegrityValidator(categories));
    }

    @Bean
    CacheManager cacheManager() {
      var cacheManager = new org.springframework.cache.support.SimpleCacheManager();
      cacheManager.setCaches(
          java.util.List.of(
              new org.springframework.cache.concurrent.ConcurrentMapCache("products")));
      return cacheManager;
    }
  }
}
