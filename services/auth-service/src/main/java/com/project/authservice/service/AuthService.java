package com.project.authservice.service;

import com.project.authservice.entity.AuthProvider;
import com.project.authservice.entity.RefreshToken;
import com.project.authservice.entity.Role;
import com.project.authservice.entity.User;
import com.project.authservice.entity.UserCredential;
import com.project.authservice.exception.AuthException;
import com.project.authservice.exception.TokenRefreshException;
import com.project.authservice.exception.UserAlreadyExistsException;
import com.project.authservice.exception.WrongCodeException;
import com.project.authservice.generated.model.RegistrationRequest;
import com.project.authservice.generated.model.UserProfileDto;
import com.project.authservice.mapper.UserMapper;
import com.project.authservice.repository.RefreshTokenRepository;
import com.project.authservice.repository.RoleRepository;
import com.project.authservice.repository.UserCredentialRepository;
import com.project.authservice.repository.UserRepository;
import com.project.common.constant.Roles;
import com.project.common.event.UserEvent;
import jakarta.transaction.Transactional;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuthService {

  private final UserRepository userRepository;
  private final UserCredentialRepository userCredentialRepository;
  private final RoleRepository roleRepository;
  private final RefreshTokenRepository refreshTokenRepository;
  private final PasswordEncoder passwordEncoder;
  private final JwtService jwtService;
  private final UserMapper userMapper;
  private final UserEventPublisher userEventPublisher;
  private final TokenBlacklistService tokenBlacklistService;
  private final TwoStepLoginService twoStepLoginService;

  @Value("${jwt.refresh-token-expiration:2592000000}")
  private long refreshTokenDurationMs;

  /**
   * Public registration. Always assigns ROLE_CUSTOMER. Sellers must be promoted by an admin via
   * {@code POST /api/admin/users/{id}/assign-role/SELLER} or via the dedicated seller-onboarding
   * flow.
   */
  @Transactional
  public UserProfileDto register(RegistrationRequest request) {
    String phone = MobileNumber.normalize(request.getPhone());
    if (userRepository.existsByEmail(request.getEmail())) {
      throw new UserAlreadyExistsException("Email already in use");
    }
    Role customerRole =
        roleRepository
            .findByName(Roles.CUSTOMER)
            .orElseThrow(() -> new IllegalStateException(Roles.CUSTOMER + " role missing"));

    User user = new User();
    user.setEmail(request.getEmail());
    user.setDisplayName(request.getDisplayName());
    user.setPhone(phone);
    user.setActive(true);
    user.getRoles().add(customerRole);
    try {
      user = userRepository.saveAndFlush(user);
    } catch (DataIntegrityViolationException ex) {
      throw MobileNumber.explain(ex);
    }

    UserCredential credential = new UserCredential();
    credential.setUser(user);
    credential.setAuthProvider(AuthProvider.LOCAL);
    credential.setPasswordHash(passwordEncoder.encode(request.getPassword()));
    userCredentialRepository.save(credential);

    userEventPublisher.publish(
        UserEvent.userEventBuilder()
            .type(UserEvent.Type.CREATED)
            .userId(user.getId())
            .email(user.getEmail())
            .displayName(user.getDisplayName())
            .build());

    return userMapper.toDto(user, true);
  }

  @Transactional(dontRollbackOn = TokenRefreshException.class)
  public TokenResponseWithRefresh authenticate(
      String grantType,
      String email,
      String password,
      String refreshTokenCookie,
      String userAgent,
      String ipAddress) {
    return switch (grantType == null ? "" : grantType) {
      case "password" -> passwordGrant(email, password, userAgent, ipAddress);
      case "refresh_token" -> refreshGrant(refreshTokenCookie, userAgent, ipAddress);
      default -> throw new AuthException("Unsupported grant type: " + grantType);
    };
  }

  private TokenResponseWithRefresh passwordGrant(
      String email, String password, String userAgent, String ipAddress) {
    User user =
        userRepository
            .findByEmail(email)
            .orElseThrow(() -> new AuthException("Invalid credentials"));
    if (!user.isActive()) throw new AuthException("Account disabled");

    UserCredential cred =
        userCredentialRepository
            .findByUserIdAndAuthProvider(user.getId(), AuthProvider.LOCAL)
            .orElseThrow(() -> new AuthException("Invalid credentials"));

    if (!passwordEncoder.matches(password, cred.getPasswordHash())) {
      throw new AuthException("Invalid credentials");
    }

    TokenResponseWithRefresh result = firstStepDone(user, userAgent, ipAddress);
    if (result.getTicket() == null) publishLoggedIn(user);
    return result;
  }

  /** The second step: the ticket of the first one, and a code from the app or a backup code. */
  @Transactional(dontRollbackOn = WrongCodeException.class)
  public TokenResponseWithRefresh loginWithCode(
      String ticket, String code, String userAgent, String ipAddress) {
    User user = twoStepLoginService.redeem(ticket, code);
    publishLoggedIn(user);
    return createTokenPair(user, UUID.randomUUID(), userAgent, ipAddress);
  }

  /** Every new login of a person goes through here: tokens, or a ticket for the second step. */
  private TokenResponseWithRefresh firstStepDone(User user, String userAgent, String ipAddress) {
    return twoStepLoginService
        .ticketFor(user.getId())
        .map(TokenResponseWithRefresh::codeNeeded)
        .orElseGet(() -> createTokenPair(user, UUID.randomUUID(), userAgent, ipAddress));
  }

  private void publishLoggedIn(User user) {
    userEventPublisher.publish(
        UserEvent.userEventBuilder()
            .type(UserEvent.Type.LOGGED_IN)
            .userId(user.getId())
            .email(user.getEmail())
            .build());
  }

  private TokenResponseWithRefresh refreshGrant(
      String refreshTokenCookie, String userAgent, String ipAddress) {
    if (refreshTokenCookie == null || refreshTokenCookie.isBlank()) {
      throw new TokenRefreshException("Refresh token missing");
    }
    String hash = TokenHasher.sha256(refreshTokenCookie);

    RefreshToken stored =
        refreshTokenRepository
            .findForUpdateByTokenHash(hash)
            .orElseThrow(() -> new TokenRefreshException("Refresh token invalid"));

    // Token-reuse detection: if a previously-rotated token is presented, revoke the entire family.
    if (stored.isRevoked()) {
      log.warn(
          "Reuse of revoked refresh token detected for user={}; revoking family",
          stored.getUser().getId());
      refreshTokenRepository.revokeFamily(stored.getFamilyId());
      throw new TokenRefreshException("Refresh token revoked. Please login again.");
    }

    if (stored.getExpiryDate().isBefore(LocalDateTime.now())) {
      refreshTokenRepository.delete(stored);
      throw new TokenRefreshException("Refresh token expired");
    }

    User user = stored.getUser();
    if (!user.isActive()) {
      refreshTokenRepository.endLoginsExcept(user.getId(), null);
      throw new TokenRefreshException("Account disabled");
    }

    // Rotate: revoke old, issue new with same family id
    stored.setRevoked(true);
    refreshTokenRepository.save(stored);

    return createTokenPair(user, stored.getFamilyId(), userAgent, ipAddress);
  }

  private TokenResponseWithRefresh createTokenPair(
      User user, UUID familyId, String userAgent, String ipAddress) {
    String accessToken = jwtService.generateToken(user);

    String rawRefresh = UUID.randomUUID() + "." + UUID.randomUUID();
    String hash = TokenHasher.sha256(rawRefresh);

    RefreshToken rt = new RefreshToken();
    rt.setUser(user);
    rt.setTokenHash(hash);
    rt.setExpiryDate(LocalDateTime.now().plus(refreshTokenDurationMs, ChronoUnit.MILLIS));
    rt.setFamilyId(familyId);
    rt.setUserAgent(
        userAgent == null ? null : userAgent.substring(0, Math.min(255, userAgent.length())));
    rt.setIpAddress(ipAddress);
    refreshTokenRepository.save(rt);

    return new TokenResponseWithRefresh(accessToken, rawRefresh);
  }

  @Transactional
  public void logout(String accessToken, String refreshTokenValue) {
    if (accessToken != null && !accessToken.isBlank()) {
      try {
        tokenBlacklistService.blacklistToken(accessToken);
      } catch (Exception e) {
        log.warn("Failed to blacklist access token", e);
      }
    }
    if (refreshTokenValue != null && !refreshTokenValue.isBlank()) {
      String hash = TokenHasher.sha256(refreshTokenValue);
      refreshTokenRepository
          .findByTokenHash(hash)
          .ifPresent(
              rt -> {
                rt.setRevoked(true);
                refreshTokenRepository.save(rt);
              });
    }
  }

  @Transactional
  public void changePasswordByUserId(
      UUID userId, String oldPassword, String newPassword, String refreshToken) {
    User user =
        userRepository.findById(userId).orElseThrow(() -> new AuthException("User not found"));
    UserCredential cred =
        userCredentialRepository
            .findByUserIdAndAuthProvider(user.getId(), AuthProvider.LOCAL)
            .orElseThrow(() -> new AuthException("Password login not configured for this account"));
    if (!passwordEncoder.matches(oldPassword, cred.getPasswordHash())) {
      throw new AuthException("Invalid old password");
    }
    cred.setPasswordHash(passwordEncoder.encode(newPassword));
    userCredentialRepository.save(cred);
    // Whoever knew the old password must not stay signed in.
    refreshTokenRepository.endLoginsExcept(
        userId, LoginSessionService.familyOf(refreshTokenRepository, userId, refreshToken));

    userEventPublisher.publish(
        UserEvent.userEventBuilder()
            .type(UserEvent.Type.PASSWORD_CHANGED)
            .userId(user.getId())
            .email(user.getEmail())
            .build());
  }

  @Transactional
  public User processOAuth2User(
      String email, String displayName, String providerId, AuthProvider provider) {
    Optional<User> userOpt = userRepository.findByEmail(email);
    User user;
    if (userOpt.isPresent()) {
      user = userOpt.get();
      if (!user.isActive()) throw new AuthException("Account disabled");
      if (userCredentialRepository.findByUserIdAndAuthProvider(user.getId(), provider).isEmpty()) {
        UserCredential c = new UserCredential();
        c.setUser(user);
        c.setAuthProvider(provider);
        c.setProviderUserId(providerId);
        userCredentialRepository.save(c);
      }
    } else {
      user = new User();
      user.setEmail(email);
      user.setDisplayName(displayName);
      user.setActive(true);
      Role customer =
          roleRepository
              .findByName(Roles.CUSTOMER)
              .orElseThrow(() -> new IllegalStateException("ROLE_CUSTOMER missing"));
      user.getRoles().add(customer);
      user = userRepository.save(user);

      UserCredential c = new UserCredential();
      c.setUser(user);
      c.setAuthProvider(provider);
      c.setProviderUserId(providerId);
      userCredentialRepository.save(c);
    }
    return user;
  }

  public TokenResponseWithRefresh generateTokenPairForOAuth2(
      User user, String userAgent, String ipAddress) {
    return firstStepDone(user, userAgent, ipAddress);
  }

  /** Either both tokens, or only a ticket. */
  public static class TokenResponseWithRefresh {
    private final String accessToken;
    private final String refreshToken;
    private final String ticket;

    public TokenResponseWithRefresh(String accessToken, String refreshToken) {
      this(accessToken, refreshToken, null);
    }

    private TokenResponseWithRefresh(String accessToken, String refreshToken, String ticket) {
      this.accessToken = accessToken;
      this.refreshToken = refreshToken;
      this.ticket = ticket;
    }

    public static TokenResponseWithRefresh codeNeeded(String ticket) {
      return new TokenResponseWithRefresh(null, null, ticket);
    }

    public String getTicket() {
      return ticket;
    }

    public String getAccessToken() {
      return accessToken;
    }

    public String getRefreshToken() {
      return refreshToken;
    }
  }
}
