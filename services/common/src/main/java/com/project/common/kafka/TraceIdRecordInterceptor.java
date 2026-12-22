package com.project.common.kafka;

import com.project.common.event.BaseEvent;
import com.project.common.logging.TraceId;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.slf4j.MDC;
import org.springframework.kafka.listener.RecordInterceptor;

/** Continues the trace of the request that caused the event. */
public class TraceIdRecordInterceptor<K, V> implements RecordInterceptor<K, V> {
  @Override
  public ConsumerRecord<K, V> intercept(ConsumerRecord<K, V> message, Consumer<K, V> consumer) {
    if (message.value() instanceof BaseEvent event && event.getTraceId() != null) {
      MDC.put(TraceId.LOG_FIELD, event.getTraceId());
    }
    return message;
  }

  @Override
  public void afterRecord(ConsumerRecord<K, V> message, Consumer<K, V> consumer) {
    MDC.remove(TraceId.LOG_FIELD);
  }
}
