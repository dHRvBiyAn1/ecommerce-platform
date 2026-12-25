package com.project.authservice.service;

import com.project.authservice.entity.RefreshToken;
import com.project.authservice.generated.model.LoginSession;
import com.project.authservice.repository.RefreshTokenRepository;
import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Where a user is signed in. One login is one family of refresh tokens. */
@Service
@RequiredArgsConstructor
public class LoginSessionService {

  private final RefreshTokenRepository refreshTokenRepository;

  /**
   * @param refreshToken of the device that asks, to mark it. May be null.
   */
  @Transactional(readOnly = true)
  public List<LoginSession> list(UUID userId, String refreshToken) {
    UUID current = familyOf(refreshTokenRepository, userId, refreshToken);
    return refreshTokenRepository.findActive(userId, LocalDateTime.now()).stream()
        .map(token -> toApi(token, current))
        .toList();
  }

  @Transactional
  public void end(UUID userId, UUID sessionId) {
    refreshTokenRepository.endLogin(userId, sessionId);
  }

  /** Ends every login except the one with this refresh token. Null ends them all. */
  @Transactional
  public void endOthers(UUID userId, String refreshToken) {
    refreshTokenRepository.endLoginsExcept(
        userId, familyOf(refreshTokenRepository, userId, refreshToken));
  }

  /** Several instances may do this at the same time: a row can only be deleted once. */
  @Scheduled(cron = "0 30 3 * * *")
  @Transactional
  public void deleteExpired() {
    refreshTokenRepository.deleteExpired(LocalDateTime.now());
  }

  /** The login that this refresh token belongs to, or null when it is not one of the user. */
  static UUID familyOf(RefreshTokenRepository tokens, UUID userId, String refreshToken) {
    if (refreshToken == null) return null;
    return tokens
        .findByTokenHash(TokenHasher.sha256(refreshToken))
        .filter(token -> token.getUser().getId().equals(userId))
        .map(RefreshToken::getFamilyId)
        .orElse(null);
  }

  private static LoginSession toApi(RefreshToken token, UUID current) {
    return new LoginSession()
        .id(token.getFamilyId())
        .userAgent(token.getUserAgent())
        .lastUsedAt(token.getCreatedAt())
        .current(token.getFamilyId().equals(current));
  }
}
