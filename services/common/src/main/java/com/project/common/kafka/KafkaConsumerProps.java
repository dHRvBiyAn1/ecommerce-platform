package com.project.common.kafka;

import com.project.common.constant.Topics;
import com.project.common.event.InventoryEvent;
import com.project.common.event.OrderEvent;
import com.project.common.event.PaymentEvent;
import com.project.common.event.ProductEvent;
import com.project.common.event.UserEvent;
import java.util.HashMap;
import java.util.Map;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.common.header.Headers;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.springframework.kafka.support.serializer.ErrorHandlingDeserializer;
import org.springframework.kafka.support.serializer.JacksonJsonDeserializer;
import tools.jackson.databind.JavaType;
import tools.jackson.databind.type.TypeFactory;

/**
 * Standard Kafka consumer config every service can extend.
 *
 * <p>Wraps the JacksonJsonDeserializer with {@link ErrorHandlingDeserializer} so deserialization
 * failures end up in the configured DLT instead of poison-pilling the consumer.
 *
 * <p>Trusted packages limited to {@code com.project.common.event} for safety.
 */
public final class KafkaConsumerProps {

  private KafkaConsumerProps() {}

  public static Map<String, Object> defaults(String bootstrapServers, String groupId) {
    Map<String, Object> props = new HashMap<>();
    props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
    props.put(ConsumerConfig.GROUP_ID_CONFIG, groupId);
    props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
    props.put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false);
    props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, ErrorHandlingDeserializer.class);
    props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, ErrorHandlingDeserializer.class);
    props.put(ErrorHandlingDeserializer.KEY_DESERIALIZER_CLASS, StringDeserializer.class);
    props.put(ErrorHandlingDeserializer.VALUE_DESERIALIZER_CLASS, JacksonJsonDeserializer.class);
    props.put(JacksonJsonDeserializer.TRUSTED_PACKAGES, "com.project.common.event");
    props.put(JacksonJsonDeserializer.USE_TYPE_INFO_HEADERS, false);
    props.put(
        JacksonJsonDeserializer.VALUE_TYPE_METHOD,
        KafkaConsumerProps.class.getName() + ".eventType");
    props.put(ConsumerConfig.MAX_POLL_RECORDS_CONFIG, 50);
    props.put(ConsumerConfig.SESSION_TIMEOUT_MS_CONFIG, 30_000);
    return props;
  }

  /** Producers send no type headers, so the topic decides which event to read. */
  public static JavaType eventType(String topic, byte[] data, Headers headers) {
    Class<?> type =
        switch (topic) {
          case Topics.ORDER_EVENTS -> OrderEvent.class;
          case Topics.PAYMENT_EVENTS -> PaymentEvent.class;
          case Topics.INVENTORY_EVENTS -> InventoryEvent.class;
          case Topics.PRODUCT_EVENTS -> ProductEvent.class;
          case Topics.USER_EVENTS -> UserEvent.class;
          default -> null;
        };
    return type == null ? null : TypeFactory.createDefaultInstance().constructType(type);
  }
}
