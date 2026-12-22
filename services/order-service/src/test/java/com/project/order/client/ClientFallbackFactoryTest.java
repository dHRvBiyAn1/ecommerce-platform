package com.project.order.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.order.generated.integration.coupon.model.CouponReservationRequest;
import com.project.order.generated.integration.coupon.model.CouponTransitionRequest;
import com.project.order.generated.integration.coupon.model.RedeemCouponRequest;
import com.project.order.generated.integration.coupon.model.ValidateCouponRequest;
import com.project.order.generated.integration.inventory.model.StockReservationRequest;
import org.junit.jupiter.api.Test;

class ClientFallbackFactoryTest {

  @Test
  void productOutageAbortsCheckoutInsteadOfReturningAnEmptyProduct() {
    ProductClient fallback =
        new ProductClientFallbackFactory().create(new IllegalStateException("catalog unavailable"));

    assertThatThrownBy(() -> fallback.getProduct("product-1"))
        .isInstanceOfSatisfying(
            com.project.common.exception.BusinessException.class,
            e -> assertThat(e.getStatus().value()).isEqualTo(503))
        .hasRootCauseMessage("catalog unavailable");
  }

  @Test
  void aMissingProductIsNotReportedAsAnOutage() {
    var request =
        feign.Request.create(
            feign.Request.HttpMethod.GET, "/products/1", java.util.Map.of(), null, null, null);
    var notFound = new feign.FeignException.NotFound("missing", request, null, null);
    ProductClient fallback =
        new ProductClientFallbackFactory().create(new RuntimeException(notFound));

    assertThatThrownBy(() -> fallback.getProduct("product-1"))
        .isInstanceOf(com.project.common.exception.ResourceNotFoundException.class);
  }

  @Test
  void releasingACouponThatWasNeverReservedSucceeds() {
    var request =
        feign.Request.create(
            feign.Request.HttpMethod.POST, "/release", java.util.Map.of(), null, null, null);
    var notFound = new feign.FeignException.NotFound("missing", request, null, null);
    CouponClient fallback =
        new CouponClientFallbackFactory().create(new RuntimeException(notFound));

    assertThat(fallback.release(new CouponTransitionRequest())).isNotNull();
  }

  @Test
  void inventoryOutageFailsReservationCommitAndReleaseOperations() {
    InventoryClient fallback =
        new InventoryClientFallbackFactory()
            .create(new IllegalStateException("inventory unavailable"));
    StockReservationRequest command = new StockReservationRequest(2, "order-1");

    assertThatThrownBy(() -> fallback.reserve("product-1", command))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("Checkout aborted to prevent overselling");
    assertThatThrownBy(() -> fallback.commit("product-1", command))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("Inventory commit failed due to inventory service outage.");
    assertThatThrownBy(() -> fallback.release("product-1", command))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("Compensation release failed due to inventory service outage.");
  }

  @Test
  void couponOutageRejectsValidationAndFailsReservationTransitions() {
    CouponClient fallback =
        new CouponClientFallbackFactory().create(new IllegalStateException("coupon unavailable"));
    ValidateCouponRequest validation = new ValidateCouponRequest();
    CouponTransitionRequest transition = new CouponTransitionRequest();

    assertThat(fallback.validate(validation).getValid()).isFalse();
    assertThat(fallback.validate(validation).getReason())
        .isEqualTo("Coupon service is currently unavailable");
    assertThat(fallback.redeem(new RedeemCouponRequest()).getValid()).isFalse();
    assertThatThrownBy(() -> fallback.reserve(new CouponReservationRequest()))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("Coupon service is currently unavailable")
        .hasCauseInstanceOf(IllegalStateException.class);
    assertThatThrownBy(() -> fallback.commit(transition))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("Coupon service is currently unavailable");
    assertThatThrownBy(() -> fallback.release(transition))
        .isInstanceOf(IllegalStateException.class)
        .hasMessage("Coupon service is currently unavailable");
  }
}
