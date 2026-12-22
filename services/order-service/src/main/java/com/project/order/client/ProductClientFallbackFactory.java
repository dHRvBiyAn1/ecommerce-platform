package com.project.order.client;

import com.project.common.exception.BusinessException;
import com.project.common.exception.ResourceNotFoundException;
import com.project.order.generated.integration.product.model.ProductResponse;
import feign.FeignException;
import org.springframework.cloud.openfeign.FallbackFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Fallback factory for {@link ProductClient}. Handles catalog outages and circuit-breaker open
 * states.
 *
 * <p>We must throw an exception on catalog inquiries during outages to prevent billing items at
 * zero prices or snapshotting corrupted/empty catalog configurations into orders.
 */
@Component
public class ProductClientFallbackFactory implements FallbackFactory<ProductClient> {

  @Override
  public ProductClient create(Throwable cause) {
    return new ProductClient() {
      @Override
      public ProductResponse getProduct(String id) {
        for (Throwable current = cause; current != null; current = current.getCause()) {
          if (current instanceof FeignException.NotFound) {
            throw new ResourceNotFoundException("Product", id);
          }
        }
        throw new BusinessException(
            HttpStatus.SERVICE_UNAVAILABLE,
            "PRODUCT_UNAVAILABLE",
            "Product catalog is currently unavailable",
            cause);
      }
    };
  }
}
