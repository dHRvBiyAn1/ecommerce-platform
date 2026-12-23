package com.project.product_service.kafka;

import com.project.common.constant.Topics;
import com.project.common.event.OrderEvent;
import com.project.product_service.service.PurchaseService;
import lombok.RequiredArgsConstructor;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class OrderEventHandler {

  private final PurchaseService purchases;

  @KafkaListener(topics = Topics.ORDER_EVENTS, containerFactory = "kafkaListenerContainerFactory")
  public void handle(OrderEvent event) {
    purchases.record(event);
  }
}
