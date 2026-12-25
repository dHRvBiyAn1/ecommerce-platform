package com.project.notification.kafka;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.endsWith;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.project.common.event.PaymentEvent;
import com.project.notification.service.NotificationService;
import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class PaymentEventHandlerTest {
  @Test
  void aPartRefundNamesItsOwnAmount() {
    NotificationService notifications = mock(NotificationService.class);
    PaymentEvent event =
        PaymentEvent.paymentEventBuilder()
            .type(PaymentEvent.Type.PARTIALLY_REFUNDED)
            .orderId("order-1")
            .amount(new BigDecimal("167.00"))
            .refundAmount(new BigDecimal("59.00"))
            .currency("INR")
            .build();

    new PaymentEventHandler(notifications).handle(event);

    verify(notifications).record(any(), any(), any(), any(), any(), endsWith("INR 59.00"), any());
  }
}
