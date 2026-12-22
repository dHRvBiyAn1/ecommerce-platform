package com.project.cart;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.project.cart.client.CouponClient;
import com.project.cart.client.ProductClient;
import com.project.cart.generated.integration.coupon.model.ValidateCouponResponse;
import com.project.cart.generated.integration.product.model.ProductResponse;
import com.project.cart.generated.model.AddCartItemRequest;
import com.project.cart.generated.model.ApplyCouponRequest;
import com.project.cart.generated.model.UpdateQuantityRequest;
import com.project.cart.model.Cart;
import com.project.cart.repository.CartRepository;
import com.project.cart.service.CartService;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mongodb.MongoDBContainer;

@Testcontainers
@SpringBootTest(
    properties = {
      "spring.cloud.config.enabled=false",
      "eureka.client.enabled=false",
      "spring.security.oauth2.resourceserver.jwt.jwk-set-uri=http://localhost/unused",
      "service.auth.enabled=true",
      "service.auth.token-uri=http://localhost/unused/token",
      "service.auth.client-id=cart-service",
      "service.auth.client-secret=test-secret",
      "service.auth.scope=coupons.read"
    })
class CartMongoIntegrationTest {

  @Container static final MongoDBContainer MONGO = new MongoDBContainer("mongo:7.0");

  @Autowired private CartService cartService;

  @Autowired private CartRepository cartRepository;

  @Autowired private MongoTemplate mongoTemplate;

  @MockitoBean private ProductClient productClient;

  @MockitoBean private CouponClient couponClient;

  @DynamicPropertySource
  static void mongoProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.mongodb.uri", MONGO::getReplicaSetUrl);
  }

  @BeforeEach
  void clearCarts() {
    cartRepository.deleteAll();
  }

  @Test
  void aCustomerCannotGetTwoCarts() {
    UUID userId = UUID.randomUUID();
    cartRepository.save(Cart.builder().userId(userId).items(new java.util.ArrayList<>()).build());

    assertThatThrownBy(
            () ->
                cartRepository.save(
                    Cart.builder().userId(userId).items(new java.util.ArrayList<>()).build()))
        .isInstanceOf(org.springframework.dao.DuplicateKeyException.class);
  }

  @Test
  void mongoReloadPreservesProductSnapshotAndCouponInvalidationAfterQuantityChange() {
    UUID userId = UUID.fromString("44444444-4444-4444-4444-444444444444");
    when(productClient.getProduct("product-1"))
        .thenReturn(
            new ProductResponse()
                .id("product-1")
                .sku("SKU-1")
                .name("Snapshot product")
                .imageUrls(List.of("image-1"))
                .price(new BigDecimal("125.50"))
                .active(true));
    when(couponClient.validate(any()))
        .thenReturn(
            new ValidateCouponResponse()
                .valid(true)
                .code("SAVE10")
                .discountAmount(new BigDecimal("10.00")));

    cartService.addItem(userId, new AddCartItemRequest("product-1", 2));
    cartService.applyCoupon(userId, new ApplyCouponRequest("SAVE10"));

    Cart couponReloaded = cartRepository.findByUserId(userId).orElseThrow();
    assertThat(couponReloaded.getAppliedCouponCode()).isEqualTo("SAVE10");
    assertThat(couponReloaded.getAppliedDiscountAmount()).isEqualByComparingTo("10.00");
    assertThat(couponReloaded.getCreatedAt()).isNotNull();
    assertThat(couponReloaded.getUpdatedAt()).isNotNull();

    LocalDateTime historicalUpdatedAt = couponReloaded.getUpdatedAt().minusSeconds(5);
    mongoTemplate.updateFirst(
        Query.query(Criteria.where("_id").is(couponReloaded.getId())),
        new Update().set("updatedAt", historicalUpdatedAt),
        Cart.class);
    Cart baseline = cartRepository.findByUserId(userId).orElseThrow();
    assertThat(baseline.getAppliedCouponCode()).isEqualTo("SAVE10");
    assertThat(baseline.getAppliedDiscountAmount()).isEqualByComparingTo("10.00");
    assertThat(baseline.getUpdatedAt()).isEqualTo(historicalUpdatedAt);

    cartService.updateQuantity(userId, "product-1", new UpdateQuantityRequest(3));

    Cart reloaded = cartRepository.findByUserId(userId).orElseThrow();

    assertThat(reloaded.getCreatedAt()).isEqualTo(baseline.getCreatedAt());
    assertThat(reloaded.getUpdatedAt()).isAfter(baseline.getUpdatedAt());
    assertThat(reloaded.getItems())
        .singleElement()
        .satisfies(
            item -> {
              assertThat(item.getProductId()).isEqualTo("product-1");
              assertThat(item.getSku()).isEqualTo("SKU-1");
              assertThat(item.getProductName()).isEqualTo("Snapshot product");
              assertThat(item.getUnitPrice()).isEqualByComparingTo("125.50");
              assertThat(item.getQuantity()).isEqualTo(3);
            });
    assertThat(reloaded.getAppliedCouponCode()).isNull();
    assertThat(reloaded.getAppliedDiscountAmount()).isNull();
    assertThat(cartService.getMyCart(userId).getSubtotal()).isEqualByComparingTo("376.50");
  }
}
