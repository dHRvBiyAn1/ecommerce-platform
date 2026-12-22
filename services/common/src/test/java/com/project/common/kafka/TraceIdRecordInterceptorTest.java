package com.project.common.kafka;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.common.event.OrderEvent;
import com.project.common.logging.TraceId;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.Test;

class TraceIdRecordInterceptorTest {

  @Test
  void continuesTheEventsTraceOnlyWhileItIsHandled() {
    OrderEvent event = new OrderEvent();
    event.setTraceId("request-123");
    var message = new ConsumerRecord<String, Object>("orders", 0, 0, "key", event);
    var interceptor = new TraceIdRecordInterceptor<String, Object>();

    interceptor.intercept(message, null);
    assertThat(TraceId.current()).isEqualTo("request-123");

    interceptor.afterRecord(message, null);
    assertThat(TraceId.current()).isNull();
  }
}
