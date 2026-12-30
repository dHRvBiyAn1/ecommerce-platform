package com.project.authservice.controller;

import com.project.authservice.exception.AuthException;
import com.project.authservice.exception.InvalidScopeException;
import com.project.authservice.generated.api.AuthenticationApi;
import com.project.authservice.generated.model.ApiResponseUserProfileDto;
import com.project.authservice.generated.model.ApiResponseVoid;
import com.project.authservice.generated.model.LoginTicket;
import com.project.authservice.generated.model.OAuthProvider;
import com.project.authservice.generated.model.ProviderDiscovery;
import com.project.authservice.generated.model.ServiceTokenResponse;
import com.project.authservice.generated.model.TokenResponse;
import com.project.authservice.mapper.AuthApiMapper;
import com.project.authservice.security.AuthenticatedUserValidator;
import com.project.authservice.service.AuthService;
import com.project.authservice.service.ClientCredentialsService;
import com.project.authservice.util.CookieUtils;
import com.project.common.web.Responses;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@RestController
@RequiredArgsConstructor
public class AuthController implements AuthenticationApi {

  private final AuthService authService;
  private final ClientCredentialsService clientCredentialsService;
  private final AuthenticatedUserValidator authenticatedUserValidator;
  private final AuthApiMapper apiMapper;

  @Autowired
  private ObjectProvider<com.project.authservice.security.OAuth2ClientConfig.OAuth2EnabledFlag>
      oauth2Flag;

  @Value("${oauth2.google.client-id:}")
  private String googleId;

  @Value("${oauth2.github.client-id:}")
  private String githubId;

  @Value("${jwt.refresh-token-expiration:2592000000}")
  private long refreshTokenDurationMs;

  @Value("${security.cookies.secure:true}")
  private boolean secureCookie;

  @Override
  public ResponseEntity<ApiResponseUserProfileDto> register(
      com.project.authservice.generated.model.RegistrationRequest request) {
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(apiMapper.toApiUserProfile(Responses.created(authService.register(request))));
  }

  /**
   * OAuth2-style token endpoint supporting {@code password}, {@code login_code}, {@code
   * refresh_token}, and {@code client_credentials} grants. The refresh token is delivered as an
   * HttpOnly Secure SameSite=Strict cookie; only the access token is returned in the body.
   */
  @PostMapping("/api/auth/token")
  @Operation(
      summary = "Issue an access token",
      description = "Supports password, login_code, refresh_token, and client_credentials grants")
  @ApiResponses({
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "200",
        description = "Token issued"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "202",
        description = "The password is right. A login code is needed too"),
    @io.swagger.v3.oas.annotations.responses.ApiResponse(
        responseCode = "401",
        description = "Invalid credentials or requested scope")
  })
  public ResponseEntity<?> token(
      @RequestParam(value = "grant_type", required = false) String grantType,
      @RequestParam(value = "email", required = false) String email,
      @RequestParam(value = "password", required = false) String password,
      @Parameter(name = "client_id") @RequestParam(value = "client_id", required = false)
          String clientId,
      @Parameter(name = "client_secret") @RequestParam(value = "client_secret", required = false)
          String clientSecret,
      @RequestParam(value = "scope", required = false) String scope,
      @RequestParam(value = "ticket", required = false) String ticket,
      @RequestParam(value = "code", required = false) String code,
      HttpServletRequest request,
      HttpServletResponse response) {

    if (grantType == null || grantType.isBlank()) {
      return oauthError(HttpStatus.BAD_REQUEST, "invalid_request", "Missing grant_type");
    }

    if ("client_credentials".equals(grantType)) {
      try {
        ServiceTokenResponse serviceToken =
            clientCredentialsService.issue(clientId, clientSecret, scope);
        return ResponseEntity.ok(serviceToken);
      } catch (InvalidScopeException ex) {
        return oauthError(HttpStatus.BAD_REQUEST, "invalid_scope", ex.getMessage());
      } catch (AuthException ex) {
        return oauthError(HttpStatus.UNAUTHORIZED, "invalid_client", "Invalid client credentials");
      }
    }

    boolean secondStep = "login_code".equals(grantType);
    if (!secondStep && !"password".equals(grantType) && !"refresh_token".equals(grantType)) {
      return oauthError(HttpStatus.BAD_REQUEST, "unsupported_grant_type", "Unsupported grant_type");
    }

    String existingRefresh =
        CookieUtils.getCookieValue(request, CookieUtils.REFRESH_TOKEN_COOKIE_NAME);
    String userAgent = request.getHeader(HttpHeaders.USER_AGENT);
    String ipAddress = clientIp(request);

    AuthService.TokenResponseWithRefresh result =
        secondStep
            ? authService.loginWithCode(ticket, code, userAgent, ipAddress)
            : authService.authenticate(
                grantType, email, password, existingRefresh, userAgent, ipAddress);
    if (result.getTicket() != null) {
      return ResponseEntity.accepted().body(new LoginTicket().ticket(result.getTicket()));
    }

    CookieUtils.addCookie(
        response,
        CookieUtils.REFRESH_TOKEN_COOKIE_NAME,
        result.getRefreshToken(),
        (int) (refreshTokenDurationMs / 1000),
        secureCookie);

    return ResponseEntity.ok(
        Responses.success(
            new TokenResponse()
                .accessToken(result.getAccessToken())
                .tokenType(TokenResponse.TokenTypeEnum.BEARER)));
  }

  @Override
  public ResponseEntity<ApiResponseVoid> logout(String authorization, String cookie) {
    ServletRequestAttributes attributes =
        (ServletRequestAttributes) RequestContextHolder.currentRequestAttributes();
    HttpServletRequest request = attributes.getRequest();
    HttpServletResponse response = attributes.getResponse();
    String authHeader = request.getHeader(HttpHeaders.AUTHORIZATION);
    String accessToken =
        (authHeader != null && authHeader.startsWith("Bearer ")) ? authHeader.substring(7) : null;
    String refreshTokenValue =
        CookieUtils.getCookieValue(request, CookieUtils.REFRESH_TOKEN_COOKIE_NAME);
    authService.logout(accessToken, refreshTokenValue);
    CookieUtils.deleteCookie(request, response, CookieUtils.REFRESH_TOKEN_COOKIE_NAME);
    return ResponseEntity.ok(apiMapper.toApiVoid(Responses.success(null)));
  }

  /**
   * Authenticated user changes their own password. Replaces previous {@code permitAll} version that
   * NPE'd on {@code authentication.getName()}.
   */
  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<ApiResponseVoid> changePassword(
      com.project.authservice.generated.model.ChangePasswordRequest request) {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    java.util.UUID userId = authenticatedUserValidator.requireUserId(authentication);
    authService.changePasswordByUserId(
        userId,
        request.getOldPassword(),
        request.getNewPassword(),
        CookieUtils.currentRefreshToken());
    return ResponseEntity.ok(apiMapper.toApiVoid(Responses.success(null)));
  }

  @Override
  public ResponseEntity<ProviderDiscovery> providers() {
    List<OAuthProvider> providers = new ArrayList<>();
    if (!googleId.isBlank()) {
      providers.add(provider("google", "Google"));
    }
    if (!githubId.isBlank()) {
      providers.add(provider("github", "GitHub"));
    }
    var enabled =
        oauth2Flag.getIfAvailable(
            () -> new com.project.authservice.security.OAuth2ClientConfig.OAuth2EnabledFlag(false));
    return ResponseEntity.ok(
        new ProviderDiscovery().password(true).oauth2(enabled.enabled()).providers(providers));
  }

  private static OAuthProvider provider(String id, String label) {
    return new OAuthProvider()
        .id(OAuthProvider.IdEnum.fromValue(id))
        .label(label)
        .authorizationUrl("/oauth2/authorization/" + id);
  }

  private static String clientIp(HttpServletRequest req) {
    String xff = req.getHeader("X-Forwarded-For");
    if (xff != null && !xff.isBlank()) return xff.split(",")[0].trim();
    return req.getRemoteAddr();
  }

  private static ResponseEntity<Map<String, String>> oauthError(
      HttpStatus status, String error, String description) {
    return ResponseEntity.status(status)
        .body(
            Map.of(
                "error", error,
                "error_description", description));
  }
}
