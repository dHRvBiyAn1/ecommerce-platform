package com.project.order.controller;

import com.project.common.security.CurrentUser;
import com.project.common.web.Responses;
import com.project.order.generated.api.PayoutsApi;
import com.project.order.generated.model.ApiResponsePayoutOverview;
import com.project.order.generated.model.ApiResponseSellerEarnings;
import com.project.order.generated.model.ApiResponseSellerPayout;
import com.project.order.generated.model.PayoutRequest;
import com.project.order.service.SellerPayoutService;
import java.time.ZoneOffset;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class PayoutController implements PayoutsApi {

  private final SellerPayoutService payouts;

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<ApiResponsePayoutOverview> getPayouts() {
    var response = Responses.success(payouts.overview());
    return ResponseEntity.ok(
        new ApiResponsePayoutOverview()
            .status(response.getStatus())
            .message(response.getMessage())
            .traceId(response.getTraceId())
            .timestamp(response.getTimestamp().atOffset(ZoneOffset.UTC))
            .data(response.getData()));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<ApiResponseSellerPayout> createPayout(PayoutRequest request) {
    var response = Responses.created(payouts.pay(request, CurrentUser.requireId()));
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(
            new ApiResponseSellerPayout()
                .status(response.getStatus())
                .message(response.getMessage())
                .traceId(response.getTraceId())
                .timestamp(response.getTimestamp().atOffset(ZoneOffset.UTC))
                .data(response.getData()));
  }

  /** Only the caller's own money: the id comes from the token. */
  @Override
  @PreAuthorize("hasRole('SELLER')")
  public ResponseEntity<ApiResponseSellerEarnings> getSellerPayouts() {
    var response = Responses.success(payouts.earnings(CurrentUser.requireId()));
    return ResponseEntity.ok(
        new ApiResponseSellerEarnings()
            .status(response.getStatus())
            .message(response.getMessage())
            .traceId(response.getTraceId())
            .timestamp(response.getTimestamp().atOffset(ZoneOffset.UTC))
            .data(response.getData()));
  }
}
