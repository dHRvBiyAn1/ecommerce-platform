package com.project.notification.kafka;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.project.common.event.UserEvent;
import com.project.notification.service.NotificationService;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class UserEventHandlerTest {
  @Test
  void welcomeMessageIsPlainText() {
    NotificationService notifications = mock(NotificationService.class);
    UserEvent event =
        UserEvent.userEventBuilder()
            .type(UserEvent.Type.CREATED)
            .userId(UUID.randomUUID())
            .email("customer@example.com")
            .displayName("Asha")
            .build();

    new UserEventHandler(notifications).handle(event);

    verify(notifications)
        .record(
            event.getUserId(),
            "customer@example.com",
            "EMAIL",
            "ACCOUNT",
            "Welcome!",
            "Hi Asha,\n\nWelcome aboard.",
            event.getEventId());
  }
}
