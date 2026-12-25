package com.project.inventory.controller;

import com.project.common.constant.Permissions;
import com.project.common.constant.ServiceScopes;
import com.project.common.security.CurrentUser;
import com.project.inventory.application.mapper.InventoryApiMapper;
import com.project.inventory.application.validator.InventoryValidator;
import com.project.inventory.generated.api.InventoryApi;
import com.project.inventory.generated.model.InventoryRequest;
import com.project.inventory.generated.model.StockReservationRequest;
import com.project.inventory.service.InventoryService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/** Only the admin addresses pass null as the seller, which means all products. */
@RestController
@RequiredArgsConstructor
public class InventoryController implements InventoryApi {

  private final InventoryService inventoryService;
  private final InventoryValidator inventoryValidator;
  private final InventoryApiMapper apiMapper;

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.inventory.generated.model.PageInventoryResponse>
      listInventoryAsAdmin(
          @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC)
              Pageable pageable) {
    return ResponseEntity.ok(apiMapper.toApi(inventoryService.getAllInventory(null, pageable)));
  }

  @Override
  @PreAuthorize("hasRole('SELLER')")
  public ResponseEntity<com.project.inventory.generated.model.PageInventoryResponse>
      listInventoryAsSeller(
          @PageableDefault(size = 20, sort = "createdAt", direction = Sort.Direction.DESC)
              Pageable pageable) {
    return ResponseEntity.ok(
        apiMapper.toApi(inventoryService.getAllInventory(CurrentUser.requireId(), pageable)));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse>
      getInventoryByProductAsAdmin(String id) {
    return ResponseEntity.ok(inventoryService.getByProductId(id, null));
  }

  @Override
  @PreAuthorize("hasRole('SELLER')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse>
      getInventoryByProductAsSeller(String id) {
    return ResponseEntity.ok(inventoryService.getByProductId(id, CurrentUser.requireId()));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse> getInventoryBySku(
      String sku) {
    return ResponseEntity.ok(inventoryService.getBySku(sku));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<List<com.project.inventory.generated.model.InventoryResponse>>
      listLowStockInventoryAsAdmin() {
    return ResponseEntity.ok(inventoryService.getLowStockItems(null));
  }

  @Override
  @PreAuthorize("hasRole('SELLER')")
  public ResponseEntity<List<com.project.inventory.generated.model.InventoryResponse>>
      listLowStockInventoryAsSeller() {
    return ResponseEntity.ok(inventoryService.getLowStockItems(CurrentUser.requireId()));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse> createInventory(
      InventoryRequest request) {
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(inventoryService.createInventory(request));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN') and hasAuthority('" + Permissions.INVENTORY_WRITE + "')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse>
      updateInventoryAsAdmin(String id, InventoryRequest request) {
    return ResponseEntity.ok(inventoryService.updateInventory(id, request, null));
  }

  @Override
  @PreAuthorize("hasRole('SELLER') and hasAuthority('" + Permissions.INVENTORY_WRITE + "')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse>
      updateInventoryAsSeller(String id, InventoryRequest request) {
    return ResponseEntity.ok(
        inventoryService.updateInventory(id, request, CurrentUser.requireId()));
  }

  @Override
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<Void> deleteInventory(String id) {
    inventoryService.deleteInventory(id);
    return ResponseEntity.noContent().build();
  }

  @Override
  @PreAuthorize("hasRole('ADMIN') and hasAuthority('" + Permissions.INVENTORY_WRITE + "')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse> addStockAsAdmin(
      String productId, Integer quantity) {
    inventoryValidator.validatePositiveQuantity(quantity);
    return ResponseEntity.ok(inventoryService.addStock(productId, quantity, null));
  }

  @Override
  @PreAuthorize("hasRole('SELLER') and hasAuthority('" + Permissions.INVENTORY_WRITE + "')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse> addStockAsSeller(
      String productId, Integer quantity) {
    inventoryValidator.validatePositiveQuantity(quantity);
    return ResponseEntity.ok(
        inventoryService.addStock(productId, quantity, CurrentUser.requireId()));
  }

  @Override
  @PreAuthorize(
      "T(com.project.common.security.CurrentUser).isService() and hasAuthority('"
          + ServiceScopes.AUTHORITY_INVENTORY_WRITE
          + "')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse> reserveStock(
      String productId, StockReservationRequest request) {
    int quantity = request.getQuantity() == null ? 0 : request.getQuantity();
    inventoryValidator.validateReservation(quantity, request.getOrderId());
    return ResponseEntity.ok(
        inventoryService.reserveStock(productId, quantity, request.getOrderId()));
  }

  @Override
  @PreAuthorize(
      "T(com.project.common.security.CurrentUser).isService() and hasAuthority('"
          + ServiceScopes.AUTHORITY_INVENTORY_WRITE
          + "')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse> commitStock(
      String productId, StockReservationRequest request) {
    int quantity = request.getQuantity() == null ? 0 : request.getQuantity();
    inventoryValidator.validateReservation(quantity, request.getOrderId());
    return ResponseEntity.ok(
        inventoryService.commitStock(productId, quantity, request.getOrderId()));
  }

  @Override
  @PreAuthorize(
      "T(com.project.common.security.CurrentUser).isService() and hasAuthority('"
          + ServiceScopes.AUTHORITY_INVENTORY_WRITE
          + "')")
  public ResponseEntity<com.project.inventory.generated.model.InventoryResponse> releaseStock(
      String productId, StockReservationRequest request) {
    int quantity = request.getQuantity() == null ? 0 : request.getQuantity();
    inventoryValidator.validateReservation(quantity, request.getOrderId());
    return ResponseEntity.ok(
        inventoryService.releaseStock(productId, quantity, request.getOrderId()));
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<Boolean> checkStockAvailability(String productId, Integer quantity) {
    return ResponseEntity.ok(inventoryService.isInStock(productId, quantity));
  }
}
