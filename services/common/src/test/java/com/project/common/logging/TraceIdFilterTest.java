package com.project.common.logging;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.common.event.OrderEvent;
import com.project.common.web.Responses;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Collections;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class TraceIdFilterTest {

  @Test
  void keepsTheCallersIdForLogsEventsAndForwardedHeaders() throws Exception {
    assertThat(idSeenDuringRequest("request-123")).isEqualTo("request-123");
    assertThat(TraceId.current()).isNull();
  }

  @Test
  void replacesAnIdThatCouldForgeLogLinesOrResponses() throws Exception {
    assertThat(idSeenDuringRequest("x\"} fake\nline")).matches("[0-9a-f-]{36}");
    assertThat(idSeenDuringRequest("a".repeat(65))).matches("[0-9a-f-]{36}");
    assertThat(idSeenDuringRequest(null)).matches("[0-9a-f-]{36}");
  }

  private static String idSeenDuringRequest(String sent) throws Exception {
    MockHttpServletRequest request = new MockHttpServletRequest("GET", "/orders");
    if (sent != null) request.addHeader("x-request-id", sent);
    AtomicReference<String> seen = new AtomicReference<>();
    new TraceIdFilter()
        .doFilter(
            request,
            new MockHttpServletResponse(),
            (req, res) -> {
              HttpServletRequest forwarded = (HttpServletRequest) req;
              seen.set(TraceId.current());
              assertThat(forwarded.getHeader(TraceId.HEADER)).isEqualTo(seen.get());
              assertThat(Collections.list(forwarded.getHeaderNames()))
                  .filteredOn(TraceId.HEADER::equalsIgnoreCase)
                  .hasSize(1);
              assertThat(new OrderEvent().getTraceId()).isEqualTo(seen.get());
              assertThat(Responses.success("ok").getTraceId()).isEqualTo(seen.get());
            });
    return seen.get();
  }
}
