package com.project.product_service.service.impl;

import com.project.common.activity.Activity;
import com.project.common.exception.DuplicateResourceException;
import com.project.common.exception.ResourceNotFoundException;
import com.project.common.exception.ValidationException;
import com.project.product_service.application.mapper.ProductMapper;
import com.project.product_service.application.validator.CategoryIntegrityValidator;
import com.project.product_service.application.validator.ProductAccessValidator;
import com.project.product_service.generated.model.ProductFacets;
import com.project.product_service.generated.model.ProductRequest;
import com.project.product_service.generated.model.ProductResponse;
import com.project.product_service.model.Product;
import com.project.product_service.repository.ProductFilter;
import com.project.product_service.repository.ProductRepository;
import com.project.product_service.service.ProductEventPublisher;
import com.project.product_service.service.ProductService;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class ProductServiceImpl implements ProductService {

  private static final int SUGGESTIONS = 6;

  private final ProductRepository productRepository;
  private final ProductEventPublisher eventPublisher;
  private final ProductMapper productMapper;
  private final ProductAccessValidator productAccessValidator;
  private final CategoryIntegrityValidator categoryIntegrityValidator;

  @Override
  public Page<ProductResponse> getAllActiveProducts(Pageable pageable) {
    return productRepository
        .findByActiveTrueAndApprovalStatus(
            com.project.product_service.model.ProductApprovalStatus.APPROVED, publicOrder(pageable))
        .map(productMapper::toResponse);
  }

  @Override
  public Page<ProductResponse> browse(ProductFilter filter, Pageable pageable) {
    return productRepository.browse(filter, publicOrder(pageable)).map(productMapper::toResponse);
  }

  @Override
  public ProductFacets countFacets(ProductFilter filter) {
    return productRepository.countFacets(filter);
  }

  @Override
  public List<ProductResponse> suggest(String typed) {
    return productRepository.suggest(typed, SUGGESTIONS).stream()
        .map(productMapper::toResponse)
        .toList();
  }

  @Override
  @Cacheable(value = "products", key = "#id", sync = true)
  public ProductResponse getProduct(String id) {
    return getProduct(id, null, false);
  }

  // Not cached: the "products" cache holds public reads only.
  @Override
  public ProductResponse getProduct(String id, UUID userId, boolean isAdmin) {
    Product product =
        productRepository
            .findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Product", id));
    boolean isOwner = userId != null && userId.equals(product.getSellerId());
    boolean isPublic =
        product.isActive()
            && product.getApprovalStatus()
                == com.project.product_service.model.ProductApprovalStatus.APPROVED;
    if (!isPublic && !isOwner && !isAdmin) throw new ResourceNotFoundException("Product", id);
    ProductResponse response = productMapper.toResponse(product);
    if (isOwner || isAdmin) response.setCostPrice(product.getCostPrice());
    return response;
  }

  @Override
  public Page<ProductResponse> getProductsByCategory(String categoryId, Pageable pageable) {
    return productRepository
        .findByCategoryIdAndActiveTrueAndApprovalStatus(
            categoryId,
            com.project.product_service.model.ProductApprovalStatus.APPROVED,
            publicOrder(pageable))
        .map(productMapper::toResponse);
  }

  @Override
  public Page<ProductResponse> searchProducts(String keyword, Pageable pageable) {
    // MongoDB's active-and-approved text query is authoritative for both page content and totals.
    return productRepository
        .searchByText(keyword, publicOrder(pageable))
        .map(productMapper::toResponse);
  }

  @Override
  public Page<ProductResponse> getProductsBySeller(UUID sellerId, Pageable pageable) {
    // Sellers see ALL their products, regardless of active flag or approval status.
    return productRepository.findBySellerId(sellerId, pageable).map(productMapper::toResponse);
  }

  @Override
  @CacheEvict(value = "products", allEntries = true)
  public ProductResponse createProduct(ProductRequest request) {
    return createProduct(request, false);
  }

  @Override
  @CacheEvict(value = "products", allEntries = true)
  public ProductResponse createProduct(ProductRequest request, boolean isAdmin) {
    categoryIntegrityValidator.requireActiveCategory(request.getCategoryId());
    if (productRepository.findBySku(request.getSku()).isPresent()) {
      throw new DuplicateResourceException("SKU already exists: " + request.getSku());
    }

    Product product = new Product();
    product.setSku(request.getSku());
    product.setName(request.getName());
    product.setDescription(request.getDescription());
    product.setCategoryId(request.getCategoryId());
    product.setPrice(request.getPrice());
    product.setCostPrice(request.getCostPrice());
    product.setStockQuantity(request.getStockQuantity());
    product.setImageUrls(request.getImageUrls());
    product.setSellerId(request.getSellerId());
    product.setAttributes(
        request.getAttributes() != null ? request.getAttributes() : Collections.emptyMap());
    product.setActive(true);
    // Admin-created products are auto-approved; seller-created start PENDING.
    product.setApprovalStatus(
        isAdmin
            ? com.project.product_service.model.ProductApprovalStatus.APPROVED
            : com.project.product_service.model.ProductApprovalStatus.PENDING);
    if (isAdmin) {
      product.setReviewedAt(java.time.LocalDateTime.now());
      product.setReviewedBy(request.getSellerId()); // treat the creator as reviewer
    }

    product = productRepository.save(product);
    eventPublisher.publishCreated(product);
    return productMapper.toResponse(product);
  }

  @Override
  @CacheEvict(value = "products", allEntries = true)
  public ProductResponse updateProduct(String id, ProductRequest request, boolean isAdmin) {
    Product product =
        productRepository
            .findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Product", id));

    productAccessValidator.requireSellerOrAdmin(
        product.getSellerId(), request.getSellerId(), isAdmin);
    categoryIntegrityValidator.requireActiveCategory(request.getCategoryId());

    boolean priceChanged = product.getPrice().compareTo(request.getPrice()) != 0;
    Activity entry =
        priceChanged
            ? Activity.now(
                "Price changed",
                request.getName(),
                Activity.money(product.getPrice()) + " → " + Activity.money(request.getPrice()))
            : null;

    product.setName(request.getName());
    product.setDescription(request.getDescription());
    product.setCategoryId(request.getCategoryId());
    product.setPrice(request.getPrice());
    if (request.getCostPrice() != null) product.setCostPrice(request.getCostPrice());
    // Stock is not changed here: a form opened before a sale would bring sold units back.
    if (request.getImageUrls() != null) {
      product.setImageUrls(request.getImageUrls());
    }
    if (request.getAttributes() != null) {
      product.setAttributes(request.getAttributes());
    }

    // Seller edits to APPROVED or REJECTED listings send them (back) to review.
    // Admins can edit without resetting approval.
    if (!isAdmin
        && product.getApprovalStatus()
            != com.project.product_service.model.ProductApprovalStatus.PENDING) {
      product.setApprovalStatus(com.project.product_service.model.ProductApprovalStatus.PENDING);
      product.setRejectionReason(null);
      product.setReviewedAt(null);
      product.setReviewedBy(null);
    }

    product =
        productRepository.saveOnly(
            product,
            entry,
            "name",
            "description",
            "categoryId",
            "price",
            "costPrice",
            "imageUrls",
            "attributes",
            "approvalStatus",
            "rejectionReason",
            "reviewedAt",
            "reviewedBy");
    if (product == null) return updateProduct(id, request, isAdmin);
    eventPublisher.publishUpdated(product);
    if (priceChanged) eventPublisher.publishPriceChanged(product);

    return productMapper.toResponse(product);
  }

  @Override
  @CacheEvict(value = "products", allEntries = true)
  public ProductResponse setApprovalStatus(
      String id,
      com.project.product_service.model.ProductApprovalStatus status,
      UUID adminId,
      String rejectionReason) {
    Product product =
        productRepository
            .findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Product", id));
    if (status == com.project.product_service.model.ProductApprovalStatus.PENDING) {
      throw new IllegalArgumentException("Cannot manually set status back to PENDING");
    }
    boolean approved = status == com.project.product_service.model.ProductApprovalStatus.APPROVED;
    String reason = approved ? null : rejectionReason;
    Activity entry =
        product.getApprovalStatus() == status
                && Objects.equals(product.getRejectionReason(), reason)
            ? null
            : Activity.now(
                approved ? "Product approved" : "Product refused", product.getName(), reason);
    product.setApprovalStatus(status);
    product.setRejectionReason(reason);
    product.setReviewedAt(java.time.LocalDateTime.now());
    product.setReviewedBy(adminId);
    product =
        productRepository.saveOnly(
            product, entry, "approvalStatus", "rejectionReason", "reviewedAt", "reviewedBy");
    if (product == null) return setApprovalStatus(id, status, adminId, rejectionReason);
    log.info("Product {} {} by admin {}", id, status, adminId);
    eventPublisher.publishUpdated(product);
    return productMapper.toResponse(product);
  }

  @Override
  public Page<ProductResponse> listByApprovalStatus(
      com.project.product_service.model.ProductApprovalStatus status, Pageable pageable) {
    return productRepository.findByApprovalStatus(status, pageable).map(productMapper::toResponse);
  }

  @Override
  @CacheEvict(value = "products", allEntries = true)
  public void deleteProduct(String id, UUID sellerId, boolean isAdmin) {
    Product product =
        productRepository
            .findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Product", id));
    productAccessValidator.requireSellerOrAdmin(product.getSellerId(), sellerId, isAdmin);
    product.setActive(false);
    productRepository.saveOnly(product, "active");
    eventPublisher.publishDeleted(product);
  }

  @Override
  @CacheEvict(value = "products", allEntries = true)
  public ProductResponse setProductActiveStatus(
      String id, boolean active, UUID sellerId, boolean isAdmin) {
    Product product =
        productRepository
            .findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Product", id));
    productAccessValidator.requireSellerOrAdmin(product.getSellerId(), sellerId, isAdmin);
    product.setActive(active);
    product = productRepository.saveOnly(product, "active");
    if (active) eventPublisher.publishActivated(product);
    else eventPublisher.publishDeactivated(product);
    return productMapper.toResponse(product);
  }

  @Override
  @CacheEvict(value = "products", key = "#id")
  public void syncStock(String id, int available, Instant at) {
    productRepository.syncStock(id, available, at);
  }

  @Override
  @CacheEvict(value = "products", allEntries = true)
  public ProductResponse updateStock(
      String id, Integer stockQuantity, UUID sellerId, boolean isAdmin) {
    Product product =
        productRepository
            .findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Product", id));
    productAccessValidator.requireSellerOrAdmin(product.getSellerId(), sellerId, isAdmin);
    product.setStockQuantity(stockQuantity);
    product = productRepository.saveOnly(product, "stockQuantity");
    eventPublisher.publishStockChanged(product);
    return productMapper.toResponse(product);
  }

  @Override
  public Page<ProductResponse> getProductsByPriceRange(
      BigDecimal min, BigDecimal max, Pageable pageable) {
    return productRepository
        .findByPriceBetweenAndActiveTrue(min, max, publicOrder(pageable))
        .map(productMapper::toResponse);
  }

  @Override
  public Page<ProductResponse> filterByAttribute(String key, Object value, Pageable pageable) {
    return productRepository
        .findByAttribute(key, value, publicOrder(pageable))
        .map(productMapper::toResponse);
  }

  @Override
  public List<ProductResponse> getVariants(String id) {
    ProductResponse product = getProduct(id);
    Object family = product.getAttributes() == null ? null : product.getAttributes().get("family");
    if (family == null) return List.of();
    return productRepository.findVariants(family.toString(), product.getSellerId()).stream()
        .map(productMapper::toResponse)
        .toList();
  }

  /** The order of the products must not tell anybody which cost price is higher. */
  private static Pageable publicOrder(Pageable pageable) {
    if (pageable.getSort().getOrderFor("costPrice") != null) {
      throw new ValidationException("Products cannot be sorted by costPrice");
    }
    return pageable;
  }
}
