package com.project.authservice.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.project.authservice.entity.TwoStepLogin;
import com.project.authservice.entity.User;
import com.project.authservice.repository.TwoStepLoginRepository;
import com.project.authservice.repository.UserCredentialRepository;
import com.project.authservice.repository.UserRepository;
import com.project.common.exception.ValidationException;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

/** A server without LOGIN_CODE_KEY. Everything else is in TwoStepLoginPostgresTest. */
class TwoStepLoginServiceTest {
  private final TwoStepLoginRepository logins = mock(TwoStepLoginRepository.class);
  private final UserRepository users = mock(UserRepository.class);
  private final TwoStepLoginService service =
      new TwoStepLoginService(
          logins, users, mock(UserCredentialRepository.class), mock(PasswordEncoder.class), " ");

  @Test
  void isNotOfferedWithoutAKey() {
    UUID userId = UUID.randomUUID();
    when(users.findById(userId)).thenReturn(Optional.of(new User()));

    assertThat(service.status(userId).getAvailable()).isFalse();
    assertThatThrownBy(() -> service.setUp(userId, null))
        .isInstanceOf(ValidationException.class)
        .hasMessage("Two-step login is not set up on this server.");
  }

  @Test
  void letsNobodyInWhenTheKeyIsGone() {
    TwoStepLogin login = new TwoStepLogin(UUID.randomUUID());
    login.setEnabled(true);
    login.setSecret("00");
    login.setTicketExpiresAt(LocalDateTime.now().plusMinutes(1));
    when(logins.findForUpdateByTicketHash(any())).thenReturn(Optional.of(login));

    assertThatThrownBy(() -> service.redeem("ticket", "123456"))
        .isInstanceOf(ValidationException.class)
        .hasMessage("Two-step login is not set up on this server.");
  }
}
