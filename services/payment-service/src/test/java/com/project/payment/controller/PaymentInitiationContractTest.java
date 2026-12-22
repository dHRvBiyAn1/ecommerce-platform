package com.project.payment.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.project.common.web.Responses;
import com.project.payment.application.validator.PaymentOrderValidator;
import com.project.payment.application.validator.PaymentTransitionValidator;
import com.project.payment.client.OrderClient;
import com.project.payment.generated.integration.order.model.OrderResponse;
import com.project.payment.generated.model.PaymentRequest;
import com.project.payment.model.Payment;
import com.project.payment.repository.PaymentOperationRepository;
import com.project.payment.repository.PaymentOutboxRepository;
import com.project.payment.repository.WebhookReceiptRepository;
import com.project.payment.service.impl.PaymentGateway;
import com.project.payment.service.impl.PaymentServiceImpl;
import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import tools.jackson.databind.ObjectMapper;

class PaymentInitiationContractTest {

  @Test
  void paymentResponseCannotExposeAClientSecret() throws Exception {
    Payment payment =
        Payment.builder()
            .id("payment-1")
            .status(com.project.payment.model.PaymentStatus.PENDING)
            .amount(new BigDecimal("10.00"))
            .build();
    String json =
        new ObjectMapper()
            .writeValueAsString(
                new com.project.payment.generated.mapper.PaymentMapperImpl().toResponse(payment));
    assertThat(json).doesNotContain("clientSecret");
  }

  @Test
  void anotherUsersOrderIsRejectedBeforeTheGatewayCanCreateASecret() {
    PaymentGateway gateway = Mockito.mock(PaymentGateway.class);
    OrderClient orderClient = Mockito.mock(OrderClient.class);
    var repository = Mockito.mock(com.project.payment.repository.PaymentRepository.class);
    when(repository.findByOrderId("order-1")).thenReturn(Optional.empty());
    UUID ownerId = UUID.randomUUID();
    when(orderClient.getOrder("order-1"))
        .thenReturn(
            Responses.success(
                new OrderResponse()
                    .id("order-1")
                    .orderNumber("ORD-1")
                    .userId(ownerId)
                    .status(
                        com.project.payment.generated.integration.order.model.OrderResponse
                            .StatusEnum.fromValue("PENDING"))
                    .totalAmount(new BigDecimal("10.00"))
                    .currency("USD")));
    PaymentServiceImpl service =
        new PaymentServiceImpl(
            repository,
            Mockito.mock(PaymentOperationRepository.class),
            Mockito.mock(WebhookReceiptRepository.class),
            Mockito.mock(PaymentOutboxRepository.class),
            gateway,
            new com.project.payment.generated.mapper.PaymentMapperImpl(),
            orderClient,
            new PaymentOrderValidator(),
            new PaymentTransitionValidator(),
            tools.jackson.databind.json.JsonMapper.builder().findAndAddModules().build());

    Throwable forbidden =
        catchThrowable(
            () ->
                service.createPayment(
                    new PaymentRequest("order-1", null, "CARD", null, null, null),
                    UUID.randomUUID(),
                    "other@example.com",
                    null));
    assertThat(forbidden)
        .isInstanceOf(com.project.common.exception.ForbiddenOperationException.class)
        .extracting("status")
        .isEqualTo(org.springframework.http.HttpStatus.FORBIDDEN);
    verify(repository, never()).findByOrderId("order-1");
    verify(gateway, never()).createIntent(any());
  }
}
