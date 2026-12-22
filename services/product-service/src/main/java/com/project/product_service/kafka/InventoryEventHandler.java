package com.project.product_service.kafka;

import com.project.common.constant.Topics;
import com.project.common.event.InventoryEvent;
import com.project.product_service.repository.ProductRepository;
import com.project.product_service.service.ProductEventPublisher;
import com.project.product_service.service.ProductService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

/** Keeps the stock shown in the shop equal to the stock inventory-service sells from. */
@Component
@RequiredArgsConstructor
public class InventoryEventHandler {
  private final ProductService productService;
  private final ProductRepository productRepository;
  private final ProductEventPublisher eventPublisher;

  @KafkaListener(
      topics = Topics.INVENTORY_EVENTS,
      containerFactory = "kafkaListenerContainerFactory")
  public void handle(InventoryEvent event) {
    if (event == null || event.getProductId() == null) return;
    int available =
        event.getType() == InventoryEvent.Type.INVENTORY_DELETED ? 0 : event.getAvailableQuantity();
    productService.syncStock(event.getProductId(), available, event.getTimestamp());
  }

  /**
   * Announces every product at startup. Inventory-service answers with the owner stored and the
   * current stock, which repairs older data and missed events. Runs in the background so a slow
   * Kafka cannot delay startup.
   *
   * <p>shortcut: loads all products on every start, page through them when there are many
   * thousands.
   */
  @EventListener(ApplicationReadyEvent.class)
  public void announceProducts() {
    Thread.startVirtualThread(
        () -> productRepository.findAll().forEach(eventPublisher::publishUpdated));
  }
}
