package com.project.inventory.service;

import com.project.inventory.generated.model.InventoryRequest;
import com.project.inventory.generated.model.InventoryResponse;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface InventoryService {
  Page<InventoryResponse> getAllInventory(Pageable pageable);

  InventoryResponse getByProductId(String productId);

  InventoryResponse getBySku(String sku);

  InventoryResponse createInventory(InventoryRequest request);

  /** Does nothing when the product already has a stock record. */
  void createForNewProduct(String productId, String sku, Integer quantity);

  InventoryResponse updateInventory(String id, InventoryRequest request);

  void deleteInventory(String id);

  InventoryResponse reserveStock(String productId, int quantity, String orderId);

  InventoryResponse commitStock(String productId, int quantity, String orderId);

  InventoryResponse releaseStock(String productId, int quantity, String orderId);

  InventoryResponse addStock(String productId, int quantity);

  List<InventoryResponse> getLowStockItems();

  boolean isInStock(String productId, int quantity);
}
