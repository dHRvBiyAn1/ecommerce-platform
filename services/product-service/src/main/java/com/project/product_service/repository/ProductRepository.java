package com.project.product_service.repository;

import com.project.product_service.model.Product;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.data.mongodb.repository.Query;
import org.springframework.data.mongodb.repository.Update;

public interface ProductRepository extends MongoRepository<Product, String>, ProductBrowser {

  Page<Product> findByActiveTrue(Pageable pageable);

  Page<Product> findByActiveTrueAndApprovalStatus(
      com.project.product_service.model.ProductApprovalStatus status, Pageable pageable);

  Page<Product> findByCategoryIdAndActiveTrue(String categoryId, Pageable pageable);

  Page<Product> findByCategoryIdAndActiveTrueAndApprovalStatus(
      String categoryId,
      com.project.product_service.model.ProductApprovalStatus status,
      Pageable pageable);

  Page<Product> findBySellerIdAndActiveTrue(UUID sellerId, Pageable pageable);

  /** Sellers see their own products regardless of active flag or approval status. */
  Page<Product> findBySellerId(UUID sellerId, Pageable pageable);

  Page<Product> findByApprovalStatus(
      com.project.product_service.model.ProductApprovalStatus status, Pageable pageable);

  // Text search — only APPROVED + active are public.
  @Query("{ $text: { $search: ?0 }, active: true, approvalStatus: 'APPROVED' }")
  Page<Product> searchByText(String keyword, Pageable pageable);

  // Filter by price range — public listing, only APPROVED.
  @Query("{ price: { $gte: ?0, $lte: ?1 }, active: true, approvalStatus: 'APPROVED' }")
  Page<Product> findByPriceBetweenAndActiveTrue(BigDecimal min, BigDecimal max, Pageable pageable);

  Optional<Product> findBySku(String sku);

  /** Changes only the stock fields, so it cannot undo a product edit made at the same time. */
  @Query("{ _id: ?0, $or: [ { stockSyncedAt: null }, { stockSyncedAt: { $lte: ?2 } } ] }")
  @Update("{ $set: { stockQuantity: ?1, stockSyncedAt: ?2 } }")
  void syncStock(String id, int available, Instant at);

  /**
   * Filter active, approved products by a specific attribute key-value pair. Example: {@code
   * findByAttribute("color", "red", pageable)} Leverages the wildcard index on {@code
   * attributes.$**}.
   */
  @Query("{ 'attributes.?0': ?1, active: true, approvalStatus: 'APPROVED' }")
  Page<Product> findByAttribute(String key, Object value, Pageable pageable);

  @Query(
      value = "{ 'attributes.family': ?0, sellerId: ?1, active: true, approvalStatus: 'APPROVED' }",
      sort = "{ price: 1, _id: 1 }")
  List<Product> findVariants(String family, UUID sellerId);
}
