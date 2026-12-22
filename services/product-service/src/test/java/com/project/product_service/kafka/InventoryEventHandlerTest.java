package com.project.product_service.kafka;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.project.common.event.InventoryEvent;
import com.project.product_service.repository.ProductRepository;
import com.project.product_service.service.ProductEventPublisher;
import com.project.product_service.service.ProductService;
import org.junit.jupiter.api.Test;

class InventoryEventHandlerTest {

  private final ProductService products = mock(ProductService.class);
  private final InventoryEventHandler handler =
      new InventoryEventHandler(
          products, mock(ProductRepository.class), mock(ProductEventPublisher.class));

  @Test
  void shopShowsAvailableUnitsAndNothingOnceTheStockRecordIsDeleted() {
    InventoryEvent reserved = event(InventoryEvent.Type.STOCK_RESERVED);
    InventoryEvent deleted = event(InventoryEvent.Type.INVENTORY_DELETED);

    handler.handle(reserved);
    handler.handle(deleted);

    verify(products).syncStock("product-1", 6, reserved.getTimestamp());
    verify(products).syncStock("product-1", 0, deleted.getTimestamp());
  }

  private InventoryEvent event(InventoryEvent.Type type) {
    return InventoryEvent.inventoryEventBuilder()
        .type(type)
        .productId("product-1")
        .newQuantity(10)
        .reservedQuantity(4)
        .availableQuantity(6)
        .build();
  }
}
