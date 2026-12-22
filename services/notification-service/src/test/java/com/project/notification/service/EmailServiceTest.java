package com.project.notification.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;

class EmailServiceTest {
  @Test
  void customerTextIsNeverSentAsHtml() throws Exception {
    MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
    JavaMailSender sender = mock(JavaMailSender.class);
    when(sender.createMimeMessage()).thenReturn(message);
    EmailService service = new EmailService(sender);
    ReflectionTestUtils.setField(service, "fromAddress", "noreply@ecommerce.local");

    service.sendEmail("customer@example.com", "Welcome!", "Hi <img src=x onerror=alert(1)>");

    message.saveChanges();
    var raw = new ByteArrayOutputStream();
    message.writeTo(raw);
    assertThat(raw.toString(StandardCharsets.UTF_8))
        .contains("text/plain")
        .doesNotContain("text/html");
  }
}
