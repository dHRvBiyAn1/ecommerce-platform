package com.project.order.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.project.common.constant.Permissions;
import com.project.common.exception.GlobalExceptionHandler;
import com.project.order.OrderServiceApplication;
import com.project.order.config.SecurityConfig;
import com.project.order.generated.model.OrderResponse;
import com.project.order.generated.model.OrderStatusUpdateRequest;
import com.project.order.model.OrderStatus;
import com.project.order.service.OrderService;
import com.project.order.validation.OrderAccessValidator;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(
    value = OrderController.class,
    properties = {
      "spring.cloud.config.enabled=false",
      "spring.config.import=optional:file:/dev/null"
    })
@ContextConfiguration(classes = OrderServiceApplication.class)
@Import({
  SecurityConfig.class,
  GlobalExceptionHandler.class,
  OrderAccessValidator.class,
  com.project.order.generated.mapper.OrderApiMapperImpl.class
})
class OrderControllerSecurityTest {

  private static final UUID OWNER = UUID.fromString("11111111-1111-1111-1111-111111111111");
  private static final UUID OTHER = UUID.fromString("22222222-2222-2222-2222-222222222222");

  @Autowired private MockMvc mockMvc;

  @MockitoBean private OrderService orderService;

  @MockitoBean private JwtDecoder jwtDecoder;

  @Autowired private org.springframework.security.web.FilterChainProxy securityFilters;

  @Test
  void cookiesAndSessionsCannotSupplyBearerIdentity() throws Exception {
    var token =
        org.springframework.security.oauth2.jwt.Jwt.withTokenValue("owner-token")
            .header("alg", "none")
            .subject(OWNER.toString())
            .claim("token_type", "user")
            .claim("roles", java.util.List.of("ROLE_CUSTOMER"))
            .claim("permissions", java.util.List.of(Permissions.ORDERS_READ))
            .build();
    when(jwtDecoder.decode("owner-token")).thenReturn(token);
    when(orderService.getOrder("order-1"))
        .thenReturn(response("order-1", OWNER, OrderStatus.PENDING));
    var session = new org.springframework.mock.web.MockHttpSession();
    session.setAttribute(
        org.springframework.security.web.context.HttpSessionSecurityContextRepository
            .SPRING_SECURITY_CONTEXT_KEY,
        new org.springframework.security.core.context.SecurityContextImpl(
            new com.project.common.security.JwtAuthenticationConverter().convert(token)));

    mockMvc
        .perform(
            get("/api/v1/orders/order-1")
                .cookie(new jakarta.servlet.http.Cookie("access_token", "owner-token")))
        .andExpect(status().isUnauthorized());
    mockMvc
        .perform(get("/api/v1/orders/order-1").session(session))
        .andExpect(status().isUnauthorized());
    mockMvc
        .perform(get("/api/v1/orders/order-1").header("Authorization", "Bearer owner-token"))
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
  void customerCannotReadAnotherCustomersOrder() throws Exception {
    when(orderService.getOrder("order-1"))
        .thenReturn(response("order-1", OWNER, OrderStatus.CONFIRMED));

    mockMvc
        .perform(get("/api/v1/orders/order-1").with(customer(OTHER, Permissions.ORDERS_READ)))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value("FORBIDDEN"));
  }

  @Test
  void eachRoleReachesOnlyItsOwnAddresses() throws Exception {
    java.util.List<String> admin =
        java.util.List.of(
            "", "/order-1", "/returns", "/status/PENDING", "/sales", "/revenue", "/customers");
    for (String path : admin) {
      for (String role : java.util.List.of("ROLE_CUSTOMER", "ROLE_SELLER", "ROLE_SUPPORT")) {
        mockMvc
            .perform(get("/api/v1/orders/admin" + path).with(user(OWNER, role)))
            .andExpect(status().isForbidden());
      }
      mockMvc
          .perform(get("/api/v1/orders/admin" + path).with(user(OTHER, "ROLE_ADMIN")))
          .andExpect(status().isOk());
    }
    for (String role : java.util.List.of("ROLE_CUSTOMER", "ROLE_ADMIN")) {
      mockMvc
          .perform(get("/api/v1/orders/seller").with(user(OWNER, role)))
          .andExpect(status().isForbidden());
    }
  }

  @Test
  void anAdminIsAnOrdinaryCustomerAtTheCustomerAddresses() throws Exception {
    when(orderService.getOrder("order-1"))
        .thenReturn(response("order-1", OWNER, OrderStatus.CONFIRMED));

    mockMvc
        .perform(get("/api/v1/orders/order-1").with(user(OTHER, "ROLE_ADMIN")))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(post("/api/v1/orders/order-1/cancel").with(user(OTHER, "ROLE_ADMIN")))
        .andExpect(status().isOk());
    verify(orderService).cancelOrder("order-1", OTHER, false);
    mockMvc
        .perform(post("/api/v1/orders/admin/order-1/cancel").with(user(OWNER, "ROLE_SELLER")))
        .andExpect(status().isForbidden());
    verify(orderService, times(0)).cancelOrder(any(), any(), eq(true));
  }

  @Test
  void customerCannotTransitionOrderStatusEvenWithUpdatePermission() throws Exception {
    mockMvc
        .perform(
            put("/api/v1/orders/admin/order-1/status")
                .with(customer(OWNER, Permissions.ORDERS_UPDATE))
                .contentType("application/json")
                .content("{\"status\":\"SHIPPED\"}"))
        .andExpect(status().isForbidden());
  }

  @Test
  void customersAskForReturnsAndOnlyAdminsAnswerThem() throws Exception {
    String url = "/api/v1/orders/order-1/returns/product-1";
    String adminUrl = "/api/v1/orders/admin/order-1/returns/product-1";
    when(orderService.requestReturn("order-1", "product-1", OWNER, "Too big"))
        .thenReturn(response("order-1", OWNER, OrderStatus.DELIVERED));

    for (String reason : java.util.List.of("Too big", " ")) {
      mockMvc
          .perform(
              post(url)
                  .with(customer(OWNER, Permissions.ORDERS_CANCEL))
                  .contentType("application/json")
                  .content("{\"reason\":\"" + reason + "\"}"))
          .andExpect(reason.isBlank() ? status().isBadRequest() : status().isOk());
    }
    mockMvc
        .perform(
            put(adminUrl)
                .with(customer(OWNER, Permissions.ORDERS_REFUND))
                .contentType("application/json")
                .content("{\"approved\":true}"))
        .andExpect(status().isForbidden());
    verify(orderService, times(0)).answerReturn(any(), any(), eq(true), any());
    mockMvc
        .perform(
            put(adminUrl)
                .with(
                    jwt()
                        .jwt(token -> token.subject(OTHER.toString()).claim("token_type", "user"))
                        .authorities(
                            new SimpleGrantedAuthority(Permissions.ORDERS_REFUND),
                            new SimpleGrantedAuthority("ROLE_ADMIN")))
                .contentType("application/json")
                .content("{\"approved\":true}"))
        .andExpect(status().isOk());
    verify(orderService).answerReturn("order-1", "product-1", true, null);
  }

  @Test
  void adminWithUpdatePermissionCanTransitionOrderStatus() throws Exception {
    when(orderService.updateOrderStatus(eq("order-1"), any(OrderStatusUpdateRequest.class)))
        .thenReturn(response("order-1", OWNER, OrderStatus.SHIPPED));

    mockMvc
        .perform(
            put("/api/v1/orders/admin/order-1/status")
                .with(
                    jwt()
                        .jwt(token -> token.subject(OTHER.toString()).claim("token_type", "user"))
                        .authorities(
                            new SimpleGrantedAuthority(Permissions.ORDERS_UPDATE),
                            new SimpleGrantedAuthority("ROLE_ADMIN")))
                .contentType("application/json")
                .content("{\"status\":\"SHIPPED\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.status").value("SHIPPED"));
  }

  @ParameterizedTest
  @CsvSource({"Blue Dart,BD 12345", "Blue Dart,BD1", "' ',BD12345678"})
  void badTrackingIsRefused(String courier, String trackingNumber) throws Exception {
    mockMvc
        .perform(
            put("/api/v1/orders/admin/order-1/status")
                .with(
                    customer(OTHER, Permissions.ORDERS_UPDATE)
                        .authorities(
                            new SimpleGrantedAuthority(Permissions.ORDERS_UPDATE),
                            new SimpleGrantedAuthority("ROLE_ADMIN")))
                .contentType("application/json")
                .content(
                    "{\"status\":\"SHIPPED\",\"courier\":\"%s\",\"trackingNumber\":\"%s\"}"
                        .formatted(courier, trackingNumber)))
        .andExpect(status().isBadRequest());
    verify(orderService, times(0)).updateOrderStatus(any(), any());
  }

  @Test
  void missingIdempotencyKeyRemainsAValidNonReplayableCreate() throws Exception {
    when(orderService.createOrder(any(), eq(OWNER), eq("owner@example.com"), eq(null)))
        .thenReturn(response("order-1", OWNER, OrderStatus.PENDING));

    mockMvc
        .perform(
            post("/api/v1/orders")
                .with(customer(OWNER, Permissions.ORDERS_CREATE, "owner@example.com"))
                .contentType("application/json")
                .content(validOrderRequest()))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.data.id").value("order-1"));
  }

  @Test
  void duplicateIdempotencyKeyIsForwardedForDurableReplay() throws Exception {
    when(orderService.createOrder(any(), eq(OWNER), eq("owner@example.com"), eq("checkout-1")))
        .thenReturn(response("order-1", OWNER, OrderStatus.PENDING));

    for (int attempt = 0; attempt < 2; attempt++) {
      mockMvc
          .perform(
              post("/api/v1/orders")
                  .with(customer(OWNER, Permissions.ORDERS_CREATE, "owner@example.com"))
                  .header("X-Idempotency-Key", "checkout-1")
                  .contentType("application/json")
                  .content(validOrderRequest()))
          .andExpect(status().isCreated())
          .andExpect(jsonPath("$.data.id").value("order-1"));
    }

    verify(orderService, times(2))
        .createOrder(any(), eq(OWNER), eq("owner@example.com"), eq("checkout-1"));
  }

  private static org.springframework.security.test.web.servlet.request
          .SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor
      customer(UUID userId, String authority) {
    return jwt()
        .jwt(token -> token.subject(userId.toString()).claim("token_type", "user"))
        .authorities(new SimpleGrantedAuthority(authority));
  }

  private static org.springframework.security.test.web.servlet.request
          .SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor
      customer(UUID userId, String authority, String email) {
    return jwt()
        .jwt(
            token ->
                token.subject(userId.toString()).claim("token_type", "user").claim("email", email))
        .authorities(new SimpleGrantedAuthority(authority));
  }

  private static org.springframework.security.test.web.servlet.request
          .SecurityMockMvcRequestPostProcessors.JwtRequestPostProcessor
      user(UUID userId, String role) {
    return jwt()
        .jwt(token -> token.subject(userId.toString()).claim("token_type", "user"))
        .authorities(
            new SimpleGrantedAuthority(role),
            new SimpleGrantedAuthority(Permissions.ORDERS_READ),
            new SimpleGrantedAuthority(Permissions.ORDERS_CANCEL));
  }

  private static String validOrderRequest() {
    return """
                {"items":[{"productId":"product-1","quantity":1}],"paymentMethod":"CARD",
                 "shippingAddress":{"fullName":"Owner","phone":"1234567890","street":"Main Street",
                 "city":"City","state":"State","zipCode":"12345","country":"IN"}}
                """;
  }

  private static OrderResponse response(String id, UUID userId, OrderStatus status) {
    return new OrderResponse()
        .id(id)
        .orderNumber("ORD-1")
        .userId(userId)
        .status(com.project.order.generated.model.OrderResponse.StatusEnum.valueOf(status.name()));
  }
}
