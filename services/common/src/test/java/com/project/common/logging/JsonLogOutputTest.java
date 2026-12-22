package com.project.common.logging;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@ExtendWith(OutputCaptureExtension.class)
class JsonLogOutputTest {

  @Test
  void writesOneJsonLineWithTraceAndCauseButNoEmail(CapturedOutput output) {
    SpringApplication app = new SpringApplication(Empty.class);
    app.setWebApplicationType(WebApplicationType.NONE);
    try (var context =
        app.run(
            "--logging.structured.format.console=ecs",
            "--logging.structured.json.customizer=" + EmailMaskingCustomizer.class.getName())) {
      MDC.put(TraceId.LOG_FIELD, "request-123");
      LoggerFactory.getLogger("test")
          .error(
              "Mail to {} failed", "a.b+c@shop.example", new IllegalStateException("bad x@y.io"));
    } finally {
      MDC.remove(TraceId.LOG_FIELD);
    }

    String line = output.getOut().lines().filter(l -> l.contains("Mail to")).findFirst().get();
    JsonNode json = new ObjectMapper().readTree(line);
    assertThat(json.get("message").asString()).isEqualTo("Mail to [email] failed");
    assertThat(json.get("traceId").asString()).isEqualTo("request-123");
    assertThat(line).contains("IllegalStateException", "bad [email]").doesNotContain("x@y.io");
  }

  @Configuration
  static class Empty {}
}
