package com.project.order.controller;

import com.project.common.constant.Permissions;
import com.project.common.constant.ServiceScopes;
import com.project.common.generated.model.ErrorResponse;
import com.project.common.generated.model.ResponseEnvelope;
import com.project.common.security.CurrentUser;
import com.project.common.web.Responses;
import com.project.order.application.mapper.OrderApiMapper;
import com.project.order.generated.api.OrdersApi;
import com.project.order.generated.model.OrderResponse;
import com.project.order.model.OrderStatus;
import com.project.order.service.OrderService;
import com.project.order.validation.OrderAccessValidator;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.enums.SecuritySchemeType;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.security.SecurityScheme;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@RestController
@RequiredArgsConstructor
@Tag(name = "Orders", description = "Customer order lifecycle and administrative status management")
@SecurityScheme(
    name = "bearerAuth",
    type = SecuritySchemeType.HTTP,
    scheme = "bearer",
    bearerFormat = "JWT")
@SecurityRequirement(name = "bearerAuth")
@ApiResponses({
  @io.swagger.v3.oas.annotations.responses.ApiResponse(
      responseCode = "400",
      description = "Validation failed",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
  @io.swagger.v3.oas.annotations.responses.ApiResponse(
      responseCode = "401",
      description = "Authentication required",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class))),
  @io.swagger.v3.oas.annotations.responses.ApiResponse(
      responseCode = "403",
      description = "Operation forbidden",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
})
public class OrderController implements OrdersApi {

  private final OrderService orderService;
  private final OrderAccessValidator orderAccessValidator;
  private final OrderApiMapper orderApiMapper;

  @Override
  @PreAuthorize("hasAuthority('" + Permissions.ORDERS_CREATE + "')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse> createOrder(
      com.project.order.generated.model.OrderRequest request, String idempotencyKey) {
    UUID userId = CurrentUser.requireId();
    String email = CurrentUser.email().orElse(null);
    OrderResponse response = orderService.createOrder(request, userId, email, idempotencyKey);
    return new ResponseEntity<>(envelope(Responses.created(response)), HttpStatus.CREATED);
  }

  /** Only the caller's own orders, whatever role they have. */
  @Override
  @PreAuthorize("hasAuthority('" + Permissions.ORDERS_READ + "')")
  public ResponseEntity<com.project.order.generated.model.ApiResponsePageOrderResponse> getOrders(
      @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC)
          Pageable pageable) {
    return ResponseEntity.ok(
        envelopePage(
            Responses.success(orderService.getUserOrders(CurrentUser.requireId(), pageable))));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponsePageOrderResponse>
      getAllOrders(
          UUID userId,
          @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC)
              Pageable pageable) {
    return ResponseEntity.ok(
        envelopePage(
            Responses.success(
                userId == null
                    ? orderService.getAllOrders(pageable)
                    : orderService.getUserOrders(userId, pageable))));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponsePageOrderResponse> getReturns(
      @PageableDefault(size = 20) Pageable pageable) {
    // The query has its own order, so a sort from the address is left out.
    var page = PageRequest.of(pageable.getPageNumber(), pageable.getPageSize());
    return ResponseEntity.ok(envelopePage(Responses.success(orderService.getReturns(page))));
  }

  @Override
  @PreAuthorize("hasRole('SELLER')")
  public ResponseEntity<com.project.order.generated.model.ApiResponsePageSellerOrder>
      getSellerOrders(@PageableDefault(size = 20) Pageable pageable) {
    // Always by date: sorting by the total would tell a seller about the items of others.
    var page =
        PageRequest.of(
            pageable.getPageNumber(),
            pageable.getPageSize(),
            Sort.by(Sort.Direction.DESC, "createdAt"));
    var response = Responses.success(orderService.getSellerOrders(CurrentUser.requireId(), page));
    return ResponseEntity.ok(
        new com.project.order.generated.model.ApiResponsePageSellerOrder()
            .status(response.getStatus())
            .message(response.getMessage())
            .traceId(response.getTraceId())
            .timestamp(OffsetDateTime.ofInstant(response.getTimestamp(), ZoneOffset.UTC))
            .data(orderApiMapper.toSellerApi(response.getData())));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse> getAnyOrder(
      String orderId) {
    return ResponseEntity.ok(envelope(Responses.success(orderService.getOrder(orderId))));
  }

  @Override
  @PreAuthorize(
      "T(com.project.common.security.CurrentUser).isService() ? hasAuthority('"
          + ServiceScopes.AUTHORITY_ORDERS_READ
          + "') : hasAuthority('"
          + Permissions.ORDERS_READ
          + "')")
  @Operation(summary = "Get an owned order")
  @io.swagger.v3.oas.annotations.responses.ApiResponse(
      responseCode = "404",
      description = "Order not found",
      content = @Content(schema = @Schema(implementation = ErrorResponse.class)))
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse> getOrder(
      String orderId) {
    OrderResponse order = orderService.getOrder(orderId);
    orderAccessValidator.validateRead(order.getUserId());
    return ResponseEntity.ok(envelope(Responses.success(order)));
  }

  @Override
  @PreAuthorize(
      "T(com.project.common.security.CurrentUser).isService() ? hasAuthority('"
          + ServiceScopes.AUTHORITY_ORDERS_READ
          + "') : hasAuthority('"
          + Permissions.ORDERS_READ
          + "')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse>
      getOrderByNumber(String orderNumber) {
    OrderResponse order = orderService.getOrderByNumber(orderNumber);
    orderAccessValidator.validateRead(order.getUserId());
    return ResponseEntity.ok(envelope(Responses.success(order)));
  }

  /** Order status updates (shipped/delivered) are admin-only. */
  @Override
  @PreAuthorize("hasAuthority('" + Permissions.ORDERS_UPDATE + "') and hasRole('ADMIN')")
  @Operation(summary = "Transition an order status as an administrator")
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse>
      updateOrderStatus(
          String orderId, com.project.order.generated.model.OrderStatusUpdateRequest request) {
    return ResponseEntity.ok(
        envelope(Responses.success(orderService.updateOrderStatus(orderId, request))));
  }

  @Override
  @PreAuthorize("hasAuthority('" + Permissions.ORDERS_CANCEL + "')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse> cancelOrder(
      String orderId) {
    return ResponseEntity.ok(
        envelope(
            Responses.success(orderService.cancelOrder(orderId, CurrentUser.requireId(), false))));
  }

  @Override
  @PreAuthorize("hasAuthority('" + Permissions.ORDERS_CANCEL + "') and hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse> cancelAnyOrder(
      String orderId) {
    return ResponseEntity.ok(
        envelope(
            Responses.success(orderService.cancelOrder(orderId, CurrentUser.requireId(), true))));
  }

  @Override
  @PreAuthorize("hasAuthority('" + Permissions.ORDERS_CANCEL + "')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse> requestReturn(
      String orderId, String productId, com.project.order.generated.model.ReturnRequest request) {
    return ResponseEntity.ok(
        envelope(
            Responses.success(
                orderService.requestReturn(
                    orderId, productId, CurrentUser.requireId(), request.getReason()))));
  }

  @Override
  @PreAuthorize("hasAuthority('" + Permissions.ORDERS_REFUND + "') and hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseOrderResponse> answerReturn(
      String orderId, String productId, com.project.order.generated.model.ReturnAnswer answer) {
    return ResponseEntity.ok(
        envelope(
            Responses.success(
                orderService.answerReturn(
                    orderId, productId, answer.getApproved(), answer.getReason()))));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponsePageOrderResponse>
      getOrdersByStatus(
          com.project.order.generated.model.OrderStatus status,
          @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC)
              Pageable pageable) {
    OrderStatus orderStatus = OrderStatus.valueOf(status.getValue());
    return ResponseEntity.ok(
        envelopePage(Responses.success(orderService.getOrdersByStatus(orderStatus, pageable))));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseProductSales> getProductSales(
      Integer days) {
    var response = Responses.success(orderService.getProductSales(days));
    return ResponseEntity.ok(
        new com.project.order.generated.model.ApiResponseProductSales()
            .status(response.getStatus())
            .message(response.getMessage())
            .traceId(response.getTraceId())
            .timestamp(OffsetDateTime.ofInstant(response.getTimestamp(), ZoneOffset.UTC))
            .data(response.getData()));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseDailyRevenue> getRevenue(
      Integer days) {
    var response = Responses.success(orderService.getRevenue(days));
    return ResponseEntity.ok(
        new com.project.order.generated.model.ApiResponseDailyRevenue()
            .status(response.getStatus())
            .message(response.getMessage())
            .traceId(response.getTraceId())
            .timestamp(OffsetDateTime.ofInstant(response.getTimestamp(), ZoneOffset.UTC))
            .data(response.getData()));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.order.generated.model.ApiResponseCustomerTotals>
      getCustomerTotals() {
    var response = Responses.success(orderService.getCustomerTotals());
    return ResponseEntity.ok(
        new com.project.order.generated.model.ApiResponseCustomerTotals()
            .status(response.getStatus())
            .message(response.getMessage())
            .traceId(response.getTraceId())
            .timestamp(OffsetDateTime.ofInstant(response.getTimestamp(), ZoneOffset.UTC))
            .data(response.getData()));
  }

  private com.project.order.generated.model.ApiResponseOrderResponse envelope(
      ResponseEnvelope<OrderResponse> response) {
    return new com.project.order.generated.model.ApiResponseOrderResponse()
        .status(response.getStatus())
        .message(response.getMessage())
        .traceId(response.getTraceId())
        .timestamp(OffsetDateTime.ofInstant(response.getTimestamp(), ZoneOffset.UTC))
        .data(response.getData());
  }

  private com.project.order.generated.model.ApiResponsePageOrderResponse envelopePage(
      ResponseEnvelope<Page<OrderResponse>> response) {
    return new com.project.order.generated.model.ApiResponsePageOrderResponse()
        .status(response.getStatus())
        .message(response.getMessage())
        .traceId(response.getTraceId())
        .timestamp(OffsetDateTime.ofInstant(response.getTimestamp(), ZoneOffset.UTC))
        .data(orderApiMapper.toApi(response.getData()));
  }
}
