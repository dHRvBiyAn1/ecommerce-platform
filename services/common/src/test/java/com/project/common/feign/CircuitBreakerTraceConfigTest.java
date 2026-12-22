package com.project.common.feign;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.common.logging.TraceId;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;

class CircuitBreakerTraceConfigTest {

  @Test
  void callsOnAnotherThreadKeepTheTraceId() throws Exception {
    try (var executor = new CircuitBreakerTraceConfig.TraceIdExecutor()) {
      MDC.put(TraceId.LOG_FIELD, "request-123");
      assertThat(executor.submit(TraceId::current).get()).isEqualTo("request-123");
      MDC.remove(TraceId.LOG_FIELD);
      assertThat(executor.submit(TraceId::current).get()).isNull();
    }
  }
}
