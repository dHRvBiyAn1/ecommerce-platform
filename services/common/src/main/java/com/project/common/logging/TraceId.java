package com.project.common.logging;

import org.slf4j.MDC;

/** The ID that links the log lines, calls and events caused by one request. */
public final class TraceId {
  public static final String HEADER = "X-Request-Id";
  public static final String LOG_FIELD = "traceId";

  private TraceId() {}

  public static String current() {
    return MDC.get(LOG_FIELD);
  }
}
