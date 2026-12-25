package com.project.inventory.service;

import com.project.inventory.generated.model.InventoryRequest;
import com.project.inventory.generated.model.InventoryResponse;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

/** A {@code sellerId} argument limits the call to that seller's products; null means admin. */
public interface InventoryService {
  Page<InventoryResponse> getAllInventory(UUID sellerId, Pageable pageable);

  InventoryResponse getByProductId(String productId, UUID sellerId);

  InventoryResponse getBySku(String sku);

  InventoryResponse createInventory(InventoryRequest request);

  /** Does nothing when the product already has a stock record. */
  void createForNewProduct(String productId, String sku, UUID sellerId, Integer quantity);

  /** Records the product's owner and announces its stock, so product-service can show it. */
  void linkSeller(String productId, UUID sellerId);

  void setAvailableStock(String productId, int available);

  InventoryResponse updateInventory(String id, InventoryRequest request, UUID sellerId);

  void deleteInventory(String id);

  InventoryResponse reserveStock(String productId, int quantity, String orderId);

  InventoryResponse commitStock(String productId, int quantity, String orderId);

  InventoryResponse releaseStock(String productId, int quantity, String orderId);

  InventoryResponse addStock(String productId, int quantity, UUID sellerId);

  List<InventoryResponse> getLowStockItems(UUID sellerId);

  boolean isInStock(String productId, int quantity);
}
