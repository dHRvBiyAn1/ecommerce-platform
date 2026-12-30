package com.project.product_service.service;

import com.project.product_service.generated.model.ProductFacets;
import com.project.product_service.generated.model.ProductRequest;
import com.project.product_service.generated.model.ProductResponse;
import com.project.product_service.repository.ProductFilter;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface ProductService {

  Page<ProductResponse> getAllActiveProducts(Pageable pageable);

  Page<ProductResponse> searchProducts(String keyword, Pageable pageable);

  Page<ProductResponse> getProductsByCategory(String categoryId, Pageable pageable);

  /** Public products that match every filter. */
  Page<ProductResponse> browse(ProductFilter filter, Pageable pageable);

  /** Number of public products behind each filter choice. */
  ProductFacets countFacets(ProductFilter filter);

  /** A few products for what a shopper typed so far. */
  List<ProductResponse> suggest(String typed);

  ProductResponse getProduct(String id);

  /** Like {@link #getProduct(String)}, but the owner and admins also see hidden products. */
  ProductResponse getProduct(String id, UUID userId, boolean isAdmin);

  Page<ProductResponse> getProductsBySeller(UUID sellerId, Pageable pageable);

  ProductResponse createProduct(ProductRequest request);

  /** Used when an admin creates a product directly so it auto-approves. */
  ProductResponse createProduct(ProductRequest request, boolean isAdmin);

  ProductResponse updateProduct(String id, ProductRequest request, boolean isAdmin);

  /** Admin moderation: APPROVE or REJECT a pending product. */
  ProductResponse setApprovalStatus(
      String id,
      com.project.product_service.model.ProductApprovalStatus status,
      UUID adminId,
      String rejectionReason);

  /** Admin moderation list — by approval status. */
  Page<ProductResponse> listByApprovalStatus(
      com.project.product_service.model.ProductApprovalStatus status, Pageable pageable);

  void deleteProduct(String id, UUID sellerId, boolean isAdmin);

  ProductResponse setProductActiveStatus(String id, boolean active, UUID sellerId, boolean isAdmin);

  /** Copies the stock inventory-service reported at the given time. */
  void syncStock(String id, int available, Instant at);

  ProductResponse updateStock(String id, Integer stockQuantity, UUID sellerId, boolean isAdmin);

  Page<ProductResponse> getProductsByPriceRange(BigDecimal min, BigDecimal max, Pageable pageable);

  /**
   * Filter active, approved products by a dynamic attribute key-value pair. Example: {@code
   * filterByAttribute("color", "red", pageable)}
   */
  Page<ProductResponse> filterByAttribute(String key, Object value, Pageable pageable);

  /**
   * The colours and editions of a product. Each one is a product of the same seller with the same
   * {@code family} attribute, so each has its own price and stock.
   */
  List<ProductResponse> getVariants(String id);
}
