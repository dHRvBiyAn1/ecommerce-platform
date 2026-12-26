package com.project.order.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.verifyNoMoreInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.project.common.exception.BusinessException;
import com.project.common.exception.GlobalExceptionHandler;
import com.project.order.OrderServiceApplication;
import com.project.order.config.SecurityConfig;
import com.project.order.service.SellerPayoutService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@WebMvcTest(
    value = PayoutController.class,
    properties = {
      "spring.cloud.config.enabled=false",
      "spring.config.import=optional:file:/dev/null"
    })
@ContextConfiguration(classes = OrderServiceApplication.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class PayoutControllerSecurityTest {

  private static final UUID SELLER = UUID.fromString("11111111-1111-1111-1111-111111111111");
  private static final UUID ADMIN = UUID.fromString("22222222-2222-2222-2222-222222222222");
  private static final String ADMIN_URL = "/api/v1/orders/admin/payouts";
  private static final String SELLER_URL = "/api/v1/orders/seller/payouts";
  private static final UUID PAYOUT = UUID.fromString("33333333-3333-3333-3333-333333333333");

  @Autowired private MockMvc mockMvc;
  @MockitoBean private SellerPayoutService payouts;
  @MockitoBean private JwtDecoder jwtDecoder;

  @Test
  void onlyAdminsPayAndSellersSeeOnlyTheirOwnMoney() throws Exception {
    for (String role : List.of("ROLE_CUSTOMER", "ROLE_SELLER", "ROLE_SUPPORT")) {
      mockMvc.perform(get(ADMIN_URL).with(user(SELLER, role))).andExpect(status().isForbidden());
      for (var change : List.of(start(), finish("UTR-1"), delete(ADMIN_URL + "/" + PAYOUT))) {
        mockMvc.perform(change.with(user(SELLER, role))).andExpect(status().isForbidden());
      }
    }
    for (String role : List.of("ROLE_CUSTOMER", "ROLE_ADMIN")) {
      mockMvc.perform(get(SELLER_URL).with(user(SELLER, role))).andExpect(status().isForbidden());
    }
    verifyNoInteractions(payouts);

    mockMvc.perform(get(SELLER_URL).with(user(SELLER, "ROLE_SELLER"))).andExpect(status().isOk());
    verify(payouts).earnings(SELLER);
    mockMvc.perform(get(ADMIN_URL).with(user(ADMIN, "ROLE_ADMIN"))).andExpect(status().isOk());
    verify(payouts).overview();
    mockMvc.perform(start().with(user(ADMIN, "ROLE_ADMIN"))).andExpect(status().isCreated());
    verify(payouts).start(SELLER, ADMIN);
    mockMvc.perform(finish("UTR-1").with(user(ADMIN, "ROLE_ADMIN"))).andExpect(status().isOk());
    verify(payouts).finish(PAYOUT, "UTR-1");
    mockMvc
        .perform(delete(ADMIN_URL + "/" + PAYOUT).with(user(ADMIN, "ROLE_ADMIN")))
        .andExpect(status().isNoContent());
    verify(payouts).cancel(PAYOUT);

    for (String wrong : List.of("", "  ", "x".repeat(65))) {
      mockMvc
          .perform(finish(wrong).with(user(ADMIN, "ROLE_ADMIN")))
          .andExpect(status().isBadRequest());
    }
    verifyNoMoreInteractions(payouts);
  }

  @Test
  void theAdminReadsWhyAPayoutWasRefused() throws Exception {
    when(payouts.start(any(), any()))
        .thenThrow(
            new BusinessException(HttpStatus.CONFLICT, "PAYOUT_CHANGED", "Nothing was saved."));

    mockMvc
        .perform(start().with(user(ADMIN, "ROLE_ADMIN")))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("PAYOUT_CHANGED"))
        .andExpect(jsonPath("$.message").value("Nothing was saved."));
  }

  private static MockHttpServletRequestBuilder start() {
    return post(ADMIN_URL)
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"sellerId\":\"%s\"}".formatted(SELLER));
  }

  private static MockHttpServletRequestBuilder finish(String reference) {
    return put(ADMIN_URL + "/" + PAYOUT)
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"reference\":\"%s\"}".formatted(reference));
  }

  private static RequestPostProcessor user(UUID id, String role) {
    return jwt()
        .jwt(token -> token.subject(id.toString()).claim("token_type", "user"))
        .authorities(new SimpleGrantedAuthority(role));
  }
}
