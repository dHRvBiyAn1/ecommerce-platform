package com.project.inventory.config;

import com.project.common.sampledata.SampleIds;
import com.project.inventory.generated.model.InventoryRequest;
import com.project.inventory.repository.InventoryRepository;
import com.project.inventory.service.InventoryService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

/**
 * Seeds an inventory row per sample product. The productId/SKU pair matches what product-service
 * seeds, so the order saga's {@code InventoryClient.reserve} will find a record to operate on.
 * Quantities are deliberately varied so the storefront shows a mix of "in stock", "low stock" and
 * "sold out".
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SampleDataInitializer implements CommandLineRunner {

  private final InventoryRepository inventoryRepository;
  private final InventoryService inventoryService;

  @Value("${seed.enabled:false}")
  private boolean seedEnabled;

  @Override
  public void run(String... args) {
    if (!seedEnabled) return;
    if (inventoryRepository.count() > 0) {
      log.info("Inventory already populated ({}); skipping", inventoryRepository.count());
      return;
    }

    int i = 0;
    for (var p : SampleIds.PRODUCTS) {
      int qty = quantityFor(i++);
      inventoryService.createInventory(
          new InventoryRequest()
              .productId(p.id())
              .sku(p.sku())
              .quantity(qty)
              .lowStockThreshold(5)
              .location("WH-IN-MUM-01"));
      inventoryService.linkSeller(p.id(), p.sellerId());
    }
    log.info("Seeded {} inventory items", SampleIds.PRODUCTS.size());
  }

  /** Mix: ~70% healthy stock, ~20% low (1-4 units), ~10% sold out. */
  private static int quantityFor(int index) {
    if (index % 11 == 0) return 0; // sold out
    if (index % 7 == 0) return 1 + (index % 4); // low stock
    return 30 + (index % 12); // healthy
  }
}
