package com.project.inventory.kafka;

import com.project.common.constant.Topics;
import com.project.common.event.ProductEvent;
import com.project.inventory.service.InventoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/** Gives every new product a stock record and keeps its owner up to date. */
@Component
@RequiredArgsConstructor
public class ProductEventHandler {
  private final InventoryService inventoryService;

  @KafkaListener(topics = Topics.PRODUCT_EVENTS, containerFactory = "kafkaListenerContainerFactory")
  public void handle(ProductEvent event) {
    if (event == null || event.getType() == null) return;
    switch (event.getType()) {
      case CREATED ->
          inventoryService.createForNewProduct(
              event.getProductId(), event.getSku(), event.getSellerId(), event.getStockQuantity());
      case UPDATED -> inventoryService.linkSeller(event.getProductId(), event.getSellerId());
      case STOCK_CHANGED ->
          inventoryService.setAvailableStock(event.getProductId(), event.getStockQuantity());
      default -> {
        /* other changes do not affect stock */
      }
    }
  }
}
