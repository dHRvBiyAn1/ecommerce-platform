package com.project.product_service.controller;

import com.project.common.constant.Permissions;
import com.project.common.security.CurrentUser;
import com.project.product_service.application.mapper.ProductApiMapper;
import com.project.product_service.generated.api.ProductsApi;
import com.project.product_service.generated.model.ImageAddress;
import com.project.product_service.generated.model.ImageUpload;
import com.project.product_service.generated.model.PageProductResponse;
import com.project.product_service.generated.model.ProductExtras;
import com.project.product_service.generated.model.ProductFacets;
import com.project.product_service.generated.model.ProductRequest;
import com.project.product_service.generated.model.ProductResponse;
import com.project.product_service.generated.model.StockUpdateRequest;
import com.project.product_service.model.ProductImage;
import com.project.product_service.repository.ProductFilter;
import com.project.product_service.service.ProductImageService;
import com.project.product_service.service.ProductService;
import com.project.product_service.service.PurchaseService;
import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class ProductController implements ProductsApi {

  private final ProductService productService;
  private final PurchaseService purchaseService;
  private final ProductImageService productImageService;

  @Override
  public ResponseEntity<PageProductResponse> getAllActiveProducts(
      @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC)
          Pageable pageable) {
    return ResponseEntity.ok(ProductApiMapper.toApi(productService.getAllActiveProducts(pageable)));
  }

  @Override
  public ResponseEntity<PageProductResponse> searchProducts(
      String keyword, @PageableDefault(size = 20) Pageable pageable) {
    return ResponseEntity.ok(
        ProductApiMapper.toApi(productService.searchProducts(keyword, pageable)));
  }

  @Override
  public ResponseEntity<PageProductResponse> getProductsByCategory(
      String categoryId, @PageableDefault(size = 20) Pageable pageable) {
    return ResponseEntity.ok(
        ProductApiMapper.toApi(productService.getProductsByCategory(categoryId, pageable)));
  }

  @Override
  public ResponseEntity<PageProductResponse> browseProducts(
      String keyword,
      List<String> category,
      List<String> brand,
      List<String> feature,
      List<String> colour,
      List<String> material,
      BigDecimal minPrice,
      BigDecimal maxPrice,
      BigDecimal minRating,
      Boolean inStock,
      Boolean onSale,
      Boolean shipsFast,
      @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC)
          Pageable pageable) {
    ProductFilter filter =
        ProductFilter.of(
            keyword, category, brand, feature, colour, material, minPrice, maxPrice, minRating,
            inStock, onSale, shipsFast);
    return ResponseEntity.ok(ProductApiMapper.toApi(productService.browse(filter, pageable)));
  }

  @Override
  public ResponseEntity<List<ProductResponse>> suggestProducts(String keyword) {
    return ResponseEntity.ok(productService.suggest(keyword));
  }

  @Override
  public ResponseEntity<ProductExtras> getProductExtras(String productId) {
    return ResponseEntity.ok(
        new ProductExtras()
            .variants(productService.getVariants(productId))
            .soldLast30Days(purchaseService.soldLast30Days(productId)));
  }

  @Override
  @PreAuthorize("hasAuthority('" + Permissions.PRODUCTS_CREATE + "')")
  public ResponseEntity<ImageAddress> uploadProductImage(ImageUpload upload) {
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(
            new ImageAddress()
                .url(productImageService.save(upload.getData(), CurrentUser.requireId())));
  }

  /** A photo never changes: a new one gets a new address. */
  @Override
  public ResponseEntity<Resource> getProductImage(String imageId) {
    ProductImage image = productImageService.get(imageId);
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(image.type()))
        .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
        .body(new ByteArrayResource(image.data()));
  }

  @Override
  public ResponseEntity<ProductFacets> getProductFacets(
      String keyword,
      List<String> category,
      List<String> brand,
      List<String> feature,
      List<String> colour,
      List<String> material,
      BigDecimal minPrice,
      BigDecimal maxPrice,
      BigDecimal minRating,
      Boolean inStock,
      Boolean onSale,
      Boolean shipsFast) {
    return ResponseEntity.ok(
        productService.countFacets(
            ProductFilter.of(
                keyword, category, brand, feature, colour, material, minPrice, maxPrice, minRating,
                inStock, onSale, shipsFast)));
  }

  @Override
  public ResponseEntity<ProductResponse> getProduct(String id) {
    if (CurrentUser.isAdmin() || CurrentUser.hasRole("ROLE_SELLER")) {
      return ResponseEntity.ok(
          productService.getProduct(id, CurrentUser.requireId(), CurrentUser.isAdmin()));
    }
    return ResponseEntity.ok(productService.getProduct(id));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<PageProductResponse> getProductsBySeller(
      UUID sellerId, @PageableDefault(size = 20) Pageable pageable) {
    return ResponseEntity.ok(
        ProductApiMapper.toApi(productService.getProductsBySeller(sellerId, pageable)));
  }

  @Override
  public ResponseEntity<PageProductResponse> filterByPrice(
      BigDecimal minPrice, BigDecimal maxPrice, @PageableDefault(size = 20) Pageable pageable) {
    return ResponseEntity.ok(
        ProductApiMapper.toApi(
            productService.getProductsByPriceRange(minPrice, maxPrice, pageable)));
  }

  @Override
  public ResponseEntity<PageProductResponse> filterByAttribute(
      String key, String value, @PageableDefault(size = 20) Pageable pageable) {
    return ResponseEntity.ok(
        ProductApiMapper.toApi(productService.filterByAttribute(key, value, pageable)));
  }

  @Override
  @PreAuthorize("hasRole('SELLER') or hasRole('ADMIN')")
  public ResponseEntity<PageProductResponse> getMyProducts(
      @PageableDefault(size = 20) Pageable pageable) {
    return ResponseEntity.ok(
        ProductApiMapper.toApi(
            productService.getProductsBySeller(CurrentUser.requireId(), pageable)));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN') and hasAuthority('" + Permissions.PRODUCTS_CREATE + "')")
  public ResponseEntity<ProductResponse> createProductAsAdmin(ProductRequest productRequest) {
    productRequest.setSellerId(CurrentUser.requireId());
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(productService.createProduct(productRequest, true));
  }

  @Override
  @PreAuthorize("hasRole('SELLER') and hasAuthority('" + Permissions.PRODUCTS_CREATE + "')")
  public ResponseEntity<ProductResponse> createProductAsSeller(ProductRequest productRequest) {
    productRequest.setSellerId(CurrentUser.requireId());
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(productService.createProduct(productRequest, false));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN') and hasAuthority('" + Permissions.PRODUCTS_UPDATE + "')")
  public ResponseEntity<ProductResponse> updateProductAsAdmin(
      String id, ProductRequest productRequest) {
    productRequest.setSellerId(CurrentUser.requireId());
    return ResponseEntity.ok(productService.updateProduct(id, productRequest, true));
  }

  @Override
  @PreAuthorize("hasRole('SELLER') and hasAuthority('" + Permissions.PRODUCTS_UPDATE + "')")
  public ResponseEntity<ProductResponse> updateProductAsSeller(
      String id, ProductRequest productRequest) {
    productRequest.setSellerId(CurrentUser.requireId());
    return ResponseEntity.ok(productService.updateProduct(id, productRequest, false));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN') and hasAuthority('" + Permissions.PRODUCTS_DELETE + "')")
  public ResponseEntity<Void> deleteProductAsAdmin(String id) {
    productService.deleteProduct(id, CurrentUser.requireId(), true);
    return ResponseEntity.noContent().build();
  }

  @Override
  @PreAuthorize("hasRole('SELLER') and hasAuthority('" + Permissions.PRODUCTS_DELETE + "')")
  public ResponseEntity<Void> deleteProductAsSeller(String id) {
    productService.deleteProduct(id, CurrentUser.requireId(), false);
    return ResponseEntity.noContent().build();
  }

  @Override
  @PreAuthorize("hasRole('ADMIN') and hasAuthority('" + Permissions.PRODUCTS_UPDATE + "')")
  public ResponseEntity<ProductResponse> updateStockAsAdmin(
      String id, StockUpdateRequest stockUpdateRequest) {
    return ResponseEntity.ok(
        productService.updateStock(
            id, stockUpdateRequest.getStockQuantity(), CurrentUser.requireId(), true));
  }

  @Override
  @PreAuthorize("hasRole('SELLER') and hasAuthority('" + Permissions.PRODUCTS_UPDATE + "')")
  public ResponseEntity<ProductResponse> updateStockAsSeller(
      String id, StockUpdateRequest stockUpdateRequest) {
    return ResponseEntity.ok(
        productService.updateStock(
            id, stockUpdateRequest.getStockQuantity(), CurrentUser.requireId(), false));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN') and hasAuthority('" + Permissions.PRODUCTS_UPDATE + "')")
  public ResponseEntity<ProductResponse> toggleProductActiveAsAdmin(String id, Boolean active) {
    return ResponseEntity.ok(
        productService.setProductActiveStatus(id, active, CurrentUser.requireId(), true));
  }

  @Override
  @PreAuthorize("hasRole('SELLER') and hasAuthority('" + Permissions.PRODUCTS_UPDATE + "')")
  public ResponseEntity<ProductResponse> toggleProductActiveAsSeller(String id, Boolean active) {
    return ResponseEntity.ok(
        productService.setProductActiveStatus(id, active, CurrentUser.requireId(), false));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<ProductResponse> approveProduct(String id) {
    return ResponseEntity.ok(
        productService.setApprovalStatus(
            id,
            com.project.product_service.model.ProductApprovalStatus.APPROVED,
            CurrentUser.requireId(),
            null));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<ProductResponse> rejectProduct(String id, String reason) {
    return ResponseEntity.ok(
        productService.setApprovalStatus(
            id,
            com.project.product_service.model.ProductApprovalStatus.REJECTED,
            CurrentUser.requireId(),
            reason));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<PageProductResponse> listByApprovalStatus(
      com.project.product_service.generated.model.ProductApprovalStatus status,
      @PageableDefault(size = 50) Pageable pageable) {
    com.project.product_service.model.ProductApprovalStatus approvalStatus =
        com.project.product_service.model.ProductApprovalStatus.valueOf(status.getValue());
    return ResponseEntity.ok(
        ProductApiMapper.toApi(productService.listByApprovalStatus(approvalStatus, pageable)));
  }

  @Override
  public ResponseEntity<PageProductResponse> getProductsByCategory1(
      String id,
      @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC)
          Pageable pageable) {
    return ResponseEntity.ok(
        ProductApiMapper.toApi(productService.getProductsByCategory(id, pageable)));
  }
}
