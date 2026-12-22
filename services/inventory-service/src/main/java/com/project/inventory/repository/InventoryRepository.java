package com.project.inventory.repository;

import com.project.inventory.domain.model.InventoryItem;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface InventoryRepository extends JpaRepository<InventoryItem, String> {
  Optional<InventoryItem> findByProductId(String productId);

  Optional<InventoryItem> findBySku(String sku);

  Page<InventoryItem> findBySellerId(UUID sellerId, Pageable pageable);

  /** Every stock change takes this row lock, so concurrent orders cannot oversell. */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("SELECT i FROM InventoryItem i WHERE i.productId = :productId")
  Optional<InventoryItem> findByProductIdForUpdate(String productId);

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("SELECT i FROM InventoryItem i WHERE i.id = :id")
  Optional<InventoryItem> findByIdForUpdate(String id);

  @Query("SELECT i FROM InventoryItem i WHERE i.quantity <= i.lowStockThreshold")
  List<InventoryItem> findLowStock();
}
