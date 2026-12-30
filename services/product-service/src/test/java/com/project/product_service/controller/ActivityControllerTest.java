package com.project.product_service.controller;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.project.common.activity.Activity;
import com.project.common.exception.GlobalExceptionHandler;
import com.project.product_service.ProductServiceApplication;
import com.project.product_service.config.SecurityConfig;
import com.project.product_service.repository.ProductRepository;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

@WebMvcTest(
    value = ActivityController.class,
    properties = {
      "spring.cloud.config.enabled=false",
      "spring.config.import=optional:file:/dev/null"
    })
@ContextConfiguration(classes = ProductServiceApplication.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class ActivityControllerTest {

  private static final String URL = "/api/v1/products/admin/activity";

  @Autowired private MockMvc mockMvc;
  @MockitoBean private ProductRepository products;
  @MockitoBean private JwtDecoder jwtDecoder;

  @MockitoBean(name = "mongoMappingContext")
  private MongoMappingContext mongoMappingContext;

  @Test
  void onlyWhoMayReadTheLogGetsIt() throws Exception {
    mockMvc.perform(get(URL)).andExpect(status().isUnauthorized());
    for (String authority : List.of("ROLE_SELLER", "ROLE_ADMIN")) {
      mockMvc.perform(get(URL).with(user(authority))).andExpect(status().isForbidden());
    }
    var reader = user("ROLE_ADMIN", "audit:read");
    mockMvc.perform(get(URL).param("before", "1 OR 1").with(reader)).andExpect(status().is(400));
    verifyNoInteractions(products);

    UUID admin = UUID.randomUUID();
    Instant at = Instant.parse("2026-12-29T10:00:00.123Z");
    when(products.activityBefore("6a5f00000000000000000008"))
        .thenReturn(
            List.of(
                new Activity(
                    "7", at, admin, "boss@example.com", "Refund started", "anna", "₹9.00")));
    mockMvc
        .perform(get(URL).param("before", "6a5f00000000000000000008").with(reader))
        .andExpect(status().isOk())
        .andExpect(
            content()
                .json(
                    """
                    [{"id": "7", "at": "2026-12-29T10:00:00.123Z", "actorId": "%s",
                      "actor": "boss@example.com", "action": "Refund started", "subject": "anna",
                      "details": "₹9.00"}]
                    """
                        .formatted(admin)));
  }

  private static RequestPostProcessor user(String... authorities) {
    return jwt()
        .jwt(token -> token.claim("token_type", "user"))
        .authorities(AuthorityUtils.createAuthorityList(authorities));
  }
}
