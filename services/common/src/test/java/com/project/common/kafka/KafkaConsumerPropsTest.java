package com.project.common.kafka;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.common.constant.Topics;
import com.project.common.event.BaseEvent;
import com.project.common.event.InventoryEvent;
import com.project.common.event.OrderEvent;
import com.project.common.event.PaymentEvent;
import com.project.common.event.ProductEvent;
import com.project.common.event.UserEvent;
import java.util.stream.Stream;
import org.apache.kafka.common.header.internals.RecordHeaders;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.kafka.support.serializer.ErrorHandlingDeserializer;
import org.springframework.kafka.support.serializer.JacksonJsonSerializer;

class KafkaConsumerPropsTest {

  static Stream<Arguments> events() {
    return Stream.of(
        Arguments.of(Topics.ORDER_EVENTS, new OrderEvent()),
        Arguments.of(Topics.PAYMENT_EVENTS, new PaymentEvent()),
        Arguments.of(Topics.INVENTORY_EVENTS, new InventoryEvent()),
        Arguments.of(Topics.PRODUCT_EVENTS, new ProductEvent()),
        Arguments.of(Topics.USER_EVENTS, new UserEvent()));
  }

  @ParameterizedTest
  @MethodSource("events")
  void consumersReadEachTopicBackAsTheEventThatWasPublished(String topic, BaseEvent published) {
    var headers = new RecordHeaders();
    try (var serializer = new JacksonJsonSerializer<BaseEvent>();
        var deserializer = new ErrorHandlingDeserializer<Object>()) {
      serializer.configure(KafkaProducerProps.defaults("unused:9092"), false);
      deserializer.configure(KafkaConsumerProps.defaults("unused:9092", "test"), false);

      byte[] payload = serializer.serialize(topic, headers, published);

      assertThat(deserializer.deserialize(topic, headers, payload)).isEqualTo(published);
    }
  }
}
