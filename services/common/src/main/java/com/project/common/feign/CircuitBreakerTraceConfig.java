package com.project.common.feign;

import java.util.Map;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.MDC;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.cloud.circuitbreaker.resilience4j.Resilience4JCircuitBreakerFactory;
import org.springframework.cloud.client.circuitbreaker.Customizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Circuit breakers run calls on other threads, which would otherwise lose the trace ID. */
@Configuration
@ConditionalOnClass(Resilience4JCircuitBreakerFactory.class)
public class CircuitBreakerTraceConfig {

  @Bean
  public Customizer<Resilience4JCircuitBreakerFactory> traceIdOnCircuitBreakerThreads() {
    return factory -> factory.configureExecutorService(new TraceIdExecutor());
  }

  /** Same limits as the default cached pool. */
  static final class TraceIdExecutor extends ThreadPoolExecutor {
    TraceIdExecutor() {
      super(0, Integer.MAX_VALUE, 60, TimeUnit.SECONDS, new SynchronousQueue<>());
    }

    @Override
    public void execute(Runnable task) {
      Map<String, String> context = MDC.getCopyOfContextMap();
      super.execute(
          () -> {
            if (context != null) MDC.setContextMap(context);
            try {
              task.run();
            } finally {
              MDC.clear();
            }
          });
    }
  }
}
