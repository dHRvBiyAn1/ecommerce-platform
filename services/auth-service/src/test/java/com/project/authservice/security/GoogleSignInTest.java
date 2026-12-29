package com.project.authservice.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.project.authservice.entity.AuthProvider;
import com.project.authservice.entity.User;
import com.project.authservice.exception.AuthException;
import com.project.authservice.service.AuthService;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.util.UriComponentsBuilder;

/** What we send to Google and what we keep after. Google itself is not called. */
class GoogleSignInTest {

  private final AuthService authService = mock(AuthService.class);

  @Test
  void theSameAccountIsHintedAndAnotherAccountCanBeChosen() {
    var remembered = new Cookie("google_account", "1077");

    assertThat(sentTo("google", null, remembered))
        .containsEntry("login_hint", List.of("1077"))
        .doesNotContainKey("prompt")
        .containsKeys("state", "nonce");
    assertThat(sentTo("google", "select_account", remembered))
        .containsEntry("prompt", List.of("select_account"))
        .doesNotContainKey("login_hint");
    assertThat(sentTo("google", "none", new Cookie("other", "x")))
        .doesNotContainKeys("login_hint", "prompt");
    assertThat(sentTo("github", "select_account", remembered))
        .doesNotContainKeys("login_hint", "prompt");
  }

  @Test
  void googlesIdIsRememberedInAnHttpOnlyCookieAndTheEmailIsNowhere() throws Exception {
    User user = new User();
    when(authService.processOAuth2User("ada@example.com", "Ada", "1077", AuthProvider.GOOGLE))
        .thenReturn(user);
    when(authService.generateTokenPairForOAuth2(any(), any(), any()))
        .thenReturn(new AuthService.TokenResponseWithRefresh("access", "refresh"));

    MockHttpServletResponse response = signIn();

    Cookie account = response.getCookie("google_account");
    assertThat(account.getValue()).isEqualTo("1077");
    assertThat(account.isHttpOnly()).isTrue();
    assertThat(account.getSecure()).isTrue();
    assertThat(response.getRedirectedUrl())
        .isEqualTo("http://shop.test/oauth2/redirect#token=access&provider=GOOGLE");
    assertThat(response.getHeaders("Set-Cookie").toString()).doesNotContain("ada");
  }

  @Test
  void aUserWithTwoStepLoginGetsOnlyATicketFromGoogle() throws Exception {
    when(authService.processOAuth2User(any(), any(), any(), any())).thenReturn(new User());
    when(authService.generateTokenPairForOAuth2(any(), any(), any()))
        .thenReturn(AuthService.TokenResponseWithRefresh.codeNeeded("ticket-1"));

    MockHttpServletResponse response = signIn();

    assertThat(response.getRedirectedUrl())
        .isEqualTo("http://shop.test/oauth2/redirect#ticket=ticket-1&provider=GOOGLE");
    assertThat(response.getCookie("refresh_token")).isNull();
  }

  @Test
  void aBlockedUserGetsNoLoginFromGoogle() throws Exception {
    when(authService.processOAuth2User(any(), any(), any(), any()))
        .thenThrow(new AuthException("Account disabled"));

    MockHttpServletResponse response = signIn();

    assertThat(response.getRedirectedUrl())
        .isEqualTo("http://shop.test/oauth2/redirect#error=account_disabled");
    assertThat(response.getCookies()).isEmpty();
    verify(authService, never()).generateTokenPairForOAuth2(any(), any(), any());
  }

  private MockHttpServletResponse signIn() throws Exception {
    var handler = new CustomOAuth2SuccessHandler(authService);
    ReflectionTestUtils.setField(handler, "frontendBaseUrl", "http://shop.test");
    ReflectionTestUtils.setField(handler, "oauthRedirectPath", "/oauth2/redirect");
    ReflectionTestUtils.setField(handler, "refreshTokenDurationMs", 60_000L);
    ReflectionTestUtils.setField(handler, "secureCookie", true);
    var account =
        new DefaultOAuth2User(
            List.of(), Map.of("sub", "1077", "email", "ada@example.com", "name", "Ada"), "sub");
    var response = new MockHttpServletResponse();
    handler.onAuthenticationSuccess(
        new MockHttpServletRequest(),
        response,
        new OAuth2AuthenticationToken(account, List.of(), "google"));
    return response;
  }

  private static Map<String, List<String>> sentTo(String provider, String prompt, Cookie cookie) {
    var request = new MockHttpServletRequest("GET", "/oauth2/authorization/" + provider);
    request.setServletPath(request.getRequestURI());
    request.setCookies(cookie);
    if (prompt != null) request.setParameter("prompt", prompt);
    String url =
        new GoogleAccountHint(
                new InMemoryClientRegistrationRepository(
                    registration(CommonOAuth2Provider.GOOGLE, "google"),
                    registration(CommonOAuth2Provider.GITHUB, "github")))
            .resolve(request)
            .getAuthorizationRequestUri();
    return UriComponentsBuilder.fromUriString(url).build().getQueryParams();
  }

  private static ClientRegistration registration(CommonOAuth2Provider provider, String id) {
    return provider.getBuilder(id).clientId("id").clientSecret("secret").build();
  }
}
