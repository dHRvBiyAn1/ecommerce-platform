package com.project.product_service.controller;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.project.common.exception.ForbiddenOperationException;
import com.project.common.exception.GlobalExceptionHandler;
import com.project.product_service.application.mapper.ProductMapper;
import com.project.product_service.application.validator.CategoryIntegrityValidator;
import com.project.product_service.application.validator.ProductAccessValidator;
import com.project.product_service.config.LayeredCache;
import com.project.product_service.config.SecurityConfig;
import com.project.product_service.generated.model.ProductResponse;
import com.project.product_service.model.Product;
import com.project.product_service.model.ProductApprovalStatus;
import com.project.product_service.repository.ProductRepository;
import com.project.product_service.service.CategoryService;
import com.project.product_service.service.ProductEventPublisher;
import com.project.product_service.service.ProductService;
import com.project.product_service.service.impl.ProductServiceImpl;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mapstruct.factory.Mappers;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(
    value = {ProductController.class, ReviewController.class, WishlistController.class},
    properties = {
      "spring.cloud.config.enabled=false",
      "spring.config.import=optional:file:/dev/null"
    })
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class ProductControllerSecurityTest {

  private static final UUID SELLER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

  @Autowired private MockMvc mockMvc;

  @MockitoBean private ProductService productService;

  @MockitoBean private com.project.product_service.service.PurchaseService purchaseService;

  @MockitoBean private CategoryService categoryService;

  @MockitoBean private com.project.product_service.service.WishlistService wishlistService;

  @MockitoBean private com.project.product_service.service.ReviewService reviewService;

  @MockitoBean private com.project.product_service.service.ProductImageService productImageService;

  @MockitoBean private JwtDecoder jwtDecoder;

  @MockitoBean(name = "mongoMappingContext")
  private MongoMappingContext mongoMappingContext;

  @Autowired private org.springframework.security.web.FilterChainProxy securityFilters;

  @Test
  void cookiesAndSessionsCannotSupplyBearerIdentity() throws Exception {
    var token =
        org.springframework.security.oauth2.jwt.Jwt.withTokenValue("owner-token")
            .header("alg", "none")
            .subject(SELLER_ID.toString())
            .claim("token_type", "user")
            .claim("roles", List.of("ROLE_SELLER"))
            .claim("permissions", List.of(com.project.common.constant.Permissions.PRODUCTS_READ))
            .build();
    when(jwtDecoder.decode("owner-token")).thenReturn(token);
    when(productService.getProductsBySeller(org.mockito.ArgumentMatchers.eq(SELLER_ID), any()))
        .thenReturn(Page.empty(PageRequest.of(0, 20)));
    var session = new org.springframework.mock.web.MockHttpSession();
    session.setAttribute(
        org.springframework.security.web.context.HttpSessionSecurityContextRepository
            .SPRING_SECURITY_CONTEXT_KEY,
        new org.springframework.security.core.context.SecurityContextImpl(
            new com.project.common.security.JwtAuthenticationConverter().convert(token)));
    String url = "/api/v1/products/seller/" + SELLER_ID;

    mockMvc
        .perform(get(url).cookie(new jakarta.servlet.http.Cookie("access_token", "owner-token")))
        .andExpect(status().isUnauthorized());
    mockMvc.perform(get(url).session(session)).andExpect(status().isUnauthorized());
    mockMvc
        .perform(get(url).header("Authorization", "Bearer owner-token"))
        .andExpect(status().isOk());
    org.assertj.core.api.Assertions.assertThat(
            securityFilters.getFilterChains().stream()
                .flatMap(chain -> chain.getFilters().stream()))
        .noneMatch(
            filter ->
                filter
                    instanceof
                    org.springframework.security.web.authentication.www.BasicAuthenticationFilter);
  }

  @Test
  void onlySignedInSellersGetTheOwnerViewOfAProduct() throws Exception {
    when(jwtDecoder.decode("seller-token"))
        .thenReturn(
            org.springframework.security.oauth2.jwt.Jwt.withTokenValue("seller-token")
                .header("alg", "none")
                .subject(SELLER_ID.toString())
                .claim("token_type", "user")
                .claim("roles", List.of("ROLE_SELLER"))
                .build());
    when(productService.getProduct("pending"))
        .thenThrow(
            new com.project.common.exception.ResourceNotFoundException("Product", "pending"));
    when(productService.getProduct("pending", SELLER_ID, false)).thenReturn(new ProductResponse());

    mockMvc.perform(get("/api/v1/products/pending")).andExpect(status().isNotFound());
    mockMvc
        .perform(get("/api/v1/products/pending").header("Authorization", "Bearer seller-token"))
        .andExpect(status().isOk());
  }

  @Test
  void guestsReadReviewsButCannotWriteOrVote() throws Exception {
    mockMvc.perform(get("/api/v1/products/p-1/reviews")).andExpect(status().isOk());
    for (String path :
        List.of("p-1/reviews/mine", "reviews/r-1/vote?helpful=true", "reviews/r-1/report")) {
      mockMvc.perform(put("/api/v1/products/" + path)).andExpect(status().isUnauthorized());
    }
  }

  @Test
  void aReviewNeedsARatingFromOneToFiveAndRealText() throws Exception {
    when(jwtDecoder.decode("customer"))
        .thenReturn(
            org.springframework.security.oauth2.jwt.Jwt.withTokenValue("customer")
                .header("alg", "none")
                .subject(SELLER_ID.toString())
                .claim("token_type", "user")
                .build());
    String review =
        "{\"authorName\":\"Ada\",\"rating\":%d,\"title\":\"%s\",\"text\":\"Good\\nlamp\",\"recommend\":true}";
    for (var body :
        java.util.Map.of(
                review.formatted(5, "Nice"),
                200,
                review.formatted(6, "Nice"),
                400,
                review.formatted(5, "  "),
                400)
            .entrySet()) {
      mockMvc
          .perform(
              put("/api/v1/products/p-1/reviews/mine")
                  .header("Authorization", "Bearer customer")
                  .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                  .content(body.getKey()))
          .andExpect(status().is(body.getValue()));
    }
  }

  @Test
  void customersCannotOpenTheAdminViewsOrUploadPhotos() throws Exception {
    when(jwtDecoder.decode("customer"))
        .thenReturn(
            org.springframework.security.oauth2.jwt.Jwt.withTokenValue("customer")
                .header("alg", "none")
                .subject(SELLER_ID.toString())
                .claim("token_type", "user")
                .claim("roles", List.of("ROLE_CUSTOMER"))
                .build());
    String base = "/api/v1/products/";
    for (var request :
        List.of(
            get(base + "admin/wishlists/" + SELLER_ID),
            get(base + "admin/reviews"),
            delete(base + "admin/reviews/r-1"),
            delete(base + "admin/reviews/r-1/reports"),
            post(base + "images")
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content("{\"data\":\"iVBORw0KGgo=\"}"))) {
      mockMvc
          .perform(request.header("Authorization", "Bearer customer"))
          .andExpect(status().isForbidden());
    }
    org.mockito.Mockito.verifyNoInteractions(reviewService, wishlistService, productImageService);
  }

  @Test
  void savedProductsNeedASignIn() throws Exception {
    mockMvc.perform(get("/api/v1/products/wishlist")).andExpect(status().isUnauthorized());
  }

  @Test
  void anonymousCallCannotReadAnotherSellersPrivateCatalog() throws Exception {
    mockMvc
        .perform(get("/api/v1/products/seller/{sellerId}", SELLER_ID))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void foreignSellerCannotChangeStockThroughTheRealServiceOwnershipCheck() {
    ProductRepository products = mock(ProductRepository.class);
    Product product = product("product-1", true, ProductApprovalStatus.APPROVED);
    product.setSellerId(SELLER_ID);
    when(products.findById("product-1")).thenReturn(Optional.of(product));

    assertThrows(
        ForbiddenOperationException.class,
        () -> service(products).updateStock("product-1", 7, UUID.randomUUID(), false));
  }

  @Test
  void publicSearchKeepsTheAuthoritativeTotalWhenVisibleProductsSpanPages() {
    ProductRepository products = mock(ProductRepository.class);
    PageRequest pageable = PageRequest.of(0, 2);
    when(products.searchByText("desk", pageable))
        .thenReturn(
            new org.springframework.data.domain.PageImpl<>(
                List.of(
                    product("first", true, ProductApprovalStatus.APPROVED),
                    product("second", true, ProductApprovalStatus.APPROVED)),
                pageable,
                5));

    Page<ProductResponse> result = service(products).searchProducts("desk", pageable);

    assertEquals(
        List.of("first", "second"),
        result.getContent().stream().map(ProductResponse::getId).toList());
    assertEquals(5, result.getTotalElements());
    assertEquals(3, result.getTotalPages());
  }

  @Test
  void publicGetRejectsAProductWithoutAnApprovedStatus() {
    ProductRepository products = mock(ProductRepository.class);
    Product legacyProduct = product("legacy", true, null);
    when(products.findById("legacy")).thenReturn(Optional.of(legacyProduct));

    assertThrows(
        com.project.common.exception.ResourceNotFoundException.class,
        () -> service(products).getProduct("legacy"));
  }

  @Test
  void publicGetRejectsInactiveAndPendingProducts() {
    ProductRepository products = mock(ProductRepository.class);
    when(products.findById("inactive"))
        .thenReturn(Optional.of(product("inactive", false, ProductApprovalStatus.APPROVED)));
    when(products.findById("pending"))
        .thenReturn(Optional.of(product("pending", true, ProductApprovalStatus.PENDING)));
    ProductServiceImpl service = service(products);

    assertThrows(
        com.project.common.exception.ResourceNotFoundException.class,
        () -> service.getProduct("inactive"));
    assertThrows(
        com.project.common.exception.ResourceNotFoundException.class,
        () -> service.getProduct("pending"));
  }

  @Test
  void publicListKeepsTheAuthoritativeTotalWhenVisibleProductsSpanPages() {
    ProductRepository products = mock(ProductRepository.class);
    PageRequest pageable = PageRequest.of(0, 2);
    when(products.findByActiveTrueAndApprovalStatus(ProductApprovalStatus.APPROVED, pageable))
        .thenReturn(
            new org.springframework.data.domain.PageImpl<>(
                List.of(
                    product("first", true, ProductApprovalStatus.APPROVED),
                    product("second", true, ProductApprovalStatus.APPROVED)),
                pageable,
                5));

    Page<ProductResponse> result = service(products).getAllActiveProducts(pageable);

    assertEquals(
        List.of("first", "second"),
        result.getContent().stream().map(ProductResponse::getId).toList());
    assertEquals(5, result.getTotalElements());
    assertEquals(3, result.getTotalPages());
  }

  @Test
  void priceFilterKeepsTheAuthoritativeTotalWhenVisibleProductsSpanPages() {
    ProductRepository products = mock(ProductRepository.class);
    PageRequest pageable = PageRequest.of(0, 2);
    when(products.findByPriceBetweenAndActiveTrue(BigDecimal.ZERO, BigDecimal.TEN, pageable))
        .thenReturn(
            new org.springframework.data.domain.PageImpl<>(
                List.of(
                    product("first", true, ProductApprovalStatus.APPROVED),
                    product("second", true, ProductApprovalStatus.APPROVED)),
                pageable,
                5));

    Page<ProductResponse> result =
        service(products).getProductsByPriceRange(BigDecimal.ZERO, BigDecimal.TEN, pageable);

    assertEquals(
        List.of("first", "second"),
        result.getContent().stream().map(ProductResponse::getId).toList());
    assertEquals(5, result.getTotalElements());
    assertEquals(3, result.getTotalPages());
  }

  @Test
  void clearingTheProductCacheRemovesTheL2ValueBeforeTheNextPublicRead() {
    RedisTemplate<String, Object> redis = mock(RedisTemplate.class);
    ValueOperations<String, Object> values = mock(ValueOperations.class);
    Map<String, Object> l2 = new HashMap<>();
    when(redis.opsForValue()).thenReturn(values);
    doAnswer(
            invocation -> {
              l2.put(invocation.getArgument(0), invocation.getArgument(1));
              return null;
            })
        .when(values)
        .set(anyString(), any(), any(Long.class), any());
    when(values.get(anyString())).thenAnswer(invocation -> l2.get(invocation.getArgument(0)));
    when(redis.keys("products:*")).thenAnswer(invocation -> Set.copyOf(l2.keySet()));
    doAnswer(
            invocation -> {
              ((java.util.Collection<String>) invocation.getArgument(0)).forEach(l2::remove);
              return null;
            })
        .when(redis)
        .delete(any(java.util.Collection.class));
    LayeredCache cache =
        new LayeredCache(
            "products",
            com.github.benmanes.caffeine.cache.Caffeine.newBuilder().build(),
            redis,
            60);
    cache.put("product-1", "visible");

    cache.clear();

    assertNull(cache.get("product-1"));
  }

  private static ProductServiceImpl service(ProductRepository products) {
    return new ProductServiceImpl(
        products,
        mock(ProductEventPublisher.class),
        Mappers.getMapper(ProductMapper.class),
        new ProductAccessValidator(),
        new CategoryIntegrityValidator(
            mock(com.project.product_service.repository.CategoryRepository.class)));
  }

  private static Product product(String id, boolean active, ProductApprovalStatus approvalStatus) {
    Product product = new Product();
    product.setId(id);
    product.setSku("SKU-" + id);
    product.setName("Desk " + id);
    product.setPrice(BigDecimal.TEN);
    product.setActive(active);
    product.setApprovalStatus(approvalStatus);
    return product;
  }
}
