package com.project.authservice.security;

import com.project.authservice.util.CookieUtils;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;

/**
 * Tells Google which account this browser used last, so that Google skips its account list. With
 * {@code ?prompt=select_account} Google shows the list. The account is Google's own id, not the
 * email address.
 */
class GoogleAccountHint implements OAuth2AuthorizationRequestResolver {

  private static final String SELECT_ACCOUNT = "select_account";

  private final OAuth2AuthorizationRequestResolver standard;

  GoogleAccountHint(ClientRegistrationRepository registrations) {
    standard =
        new DefaultOAuth2AuthorizationRequestResolver(registrations, "/oauth2/authorization");
  }

  @Override
  public OAuth2AuthorizationRequest resolve(HttpServletRequest request) {
    return withHint(standard.resolve(request), request);
  }

  @Override
  public OAuth2AuthorizationRequest resolve(HttpServletRequest request, String registrationId) {
    return withHint(standard.resolve(request, registrationId), request);
  }

  private static OAuth2AuthorizationRequest withHint(
      OAuth2AuthorizationRequest toProvider, HttpServletRequest request) {
    if (toProvider == null || !"google".equals(toProvider.getAttribute("registration_id"))) {
      return toProvider;
    }
    String account = CookieUtils.getCookieValue(request, CookieUtils.GOOGLE_ACCOUNT_COOKIE_NAME);
    Map<String, Object> extra;
    if (SELECT_ACCOUNT.equals(request.getParameter("prompt"))) {
      extra = Map.of("prompt", SELECT_ACCOUNT);
    } else if (account != null && !account.isBlank()) {
      extra = Map.of("login_hint", account);
    } else {
      return toProvider;
    }
    return OAuth2AuthorizationRequest.from(toProvider)
        .additionalParameters(parameters -> parameters.putAll(extra))
        .build();
  }
}
