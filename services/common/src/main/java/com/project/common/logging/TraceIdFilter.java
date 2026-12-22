package com.project.common.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Gives every request a trace ID and keeps the one sent by the gateway or a calling service. */
@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class TraceIdFilter extends OncePerRequestFilter {
  // Callers choose this value and it ends up in logs, so only plain IDs are accepted.
  private static final Pattern VALID = Pattern.compile("[A-Za-z0-9._-]{1,64}");

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    String sent = request.getHeader(TraceId.HEADER);
    String id = sent != null && VALID.matcher(sent).matches() ? sent : UUID.randomUUID().toString();
    MDC.put(TraceId.LOG_FIELD, id);
    long start = System.nanoTime();
    try {
      chain.doFilter(new WithTraceId(request, id), response);
    } finally {
      if (!request.getRequestURI().startsWith("/actuator")) {
        log.info(
            "{} {} -> {} in {} ms",
            request.getMethod(),
            request.getRequestURI(),
            response.getStatus(),
            (System.nanoTime() - start) / 1_000_000);
      }
      MDC.remove(TraceId.LOG_FIELD);
    }
  }

  private static final class WithTraceId extends HttpServletRequestWrapper {
    private final String id;

    private WithTraceId(HttpServletRequest request, String id) {
      super(request);
      this.id = id;
    }

    @Override
    public String getHeader(String name) {
      return TraceId.HEADER.equalsIgnoreCase(name) ? id : super.getHeader(name);
    }

    @Override
    public Enumeration<String> getHeaders(String name) {
      return TraceId.HEADER.equalsIgnoreCase(name)
          ? Collections.enumeration(Set.of(id))
          : super.getHeaders(name);
    }

    @Override
    public Enumeration<String> getHeaderNames() {
      Set<String> names = new LinkedHashSet<>(Collections.list(super.getHeaderNames()));
      names.removeIf(TraceId.HEADER::equalsIgnoreCase);
      names.add(TraceId.HEADER);
      return Collections.enumeration(names);
    }
  }
}
