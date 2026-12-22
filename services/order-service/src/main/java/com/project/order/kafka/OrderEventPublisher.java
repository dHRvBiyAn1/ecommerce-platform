package com.project.order.kafka;

import com.project.common.constant.Topics;
import com.project.common.event.OrderEvent;
import com.project.order.model.OutboxEvent;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Slf4j
@Service
@RequiredArgsConstructor
public class OrderEventPublisher {

  private final KafkaTemplate<String, Object> kafkaTemplate;
  private final ObjectMapper objectMapper;

  public CompletionStage<Void> publish(OutboxEvent outboxEvent) {
    final OrderEvent event;
    try {
      event = objectMapper.readValue(outboxEvent.getPayload(), OrderEvent.class);
    } catch (JacksonException exception) {
      return CompletableFuture.failedFuture(exception);
    }
    return kafkaTemplate
        .send(Topics.ORDER_EVENTS, event.getOrderId(), event)
        .thenApply(result -> null);
  }
}
