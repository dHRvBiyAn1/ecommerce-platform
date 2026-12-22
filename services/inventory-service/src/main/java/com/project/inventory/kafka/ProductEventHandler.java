package com.project.inventory.kafka;

import com.project.common.constant.Topics;
import com.project.common.event.ProductEvent;
import com.project.inventory.service.InventoryService;
import lombok.RequiredArgsConstructor;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/** Gives every new product a stock record. */
@Component
@RequiredArgsConstructor
public class ProductEventHandler {
  private final InventoryService inventoryService;

  @KafkaListener(topics = Topics.PRODUCT_EVENTS, containerFactory = "kafkaListenerContainerFactory")
  public void handle(ProductEvent event) {
    if (event == null || event.getType() != ProductEvent.Type.CREATED) return;
    inventoryService.createForNewProduct(
        event.getProductId(), event.getSku(), event.getStockQuantity());
  }
}
