package com.project.authservice.service;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.project.authservice.entity.AuthProvider;
import com.project.authservice.entity.TwoStepLogin;
import com.project.authservice.entity.User;
import com.project.authservice.exception.AuthException;
import com.project.authservice.exception.WrongCodeException;
import com.project.authservice.generated.model.BackupCodes;
import com.project.authservice.generated.model.TwoStepSetup;
import com.project.authservice.generated.model.TwoStepStatus;
import com.project.authservice.repository.TwoStepLoginRepository;
import com.project.authservice.repository.UserCredentialRepository;
import com.project.authservice.repository.UserRepository;
import com.project.common.exception.ValidationException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.OptionalLong;
import java.util.UUID;
import java.util.stream.Stream;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.crypto.encrypt.BytesEncryptor;
import org.springframework.security.crypto.encrypt.Encryptors;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A login with a second step: a code from an authenticator app. The row of the user is locked while
 * a code is checked, so two requests cannot use the same code.
 */
@Slf4j
@Service
public class TwoStepLoginService {
  private static final String SHOP = "Étoile";
  private static final Duration TICKET_LIFE = Duration.ofMinutes(5);
  private static final int MOST_WRONG_CODES = 5;
  private static final Duration LOCK = Duration.ofMinutes(15);
  private static final int BACKUP_CODES = 10;

  /** Fixed on purpose: the key is random already. */
  private static final String SALT = "6574c39f696c6532";

  private final TwoStepLoginRepository logins;
  private final UserRepository users;
  private final UserCredentialRepository credentials;
  private final PasswordEncoder passwords;
  private final SecureRandom random = new SecureRandom();

  /** Null when the server has no key. Then nobody can switch it on. */
  private final BytesEncryptor encryptor;

  public TwoStepLoginService(
      TwoStepLoginRepository logins,
      UserRepository users,
      UserCredentialRepository credentials,
      PasswordEncoder passwords,
      @Value("${auth.two-step.key:}") String key) {
    this.logins = logins;
    this.users = users;
    this.credentials = credentials;
    this.passwords = passwords;
    this.encryptor = key.isBlank() ? null : Encryptors.stronger(key, SALT);
  }

  @Transactional(readOnly = true)
  public TwoStepStatus status(UUID userId) {
    Optional<TwoStepLogin> login = logins.findByUserId(userId).filter(TwoStepLogin::isEnabled);
    return new TwoStepStatus()
        .available(encryptor != null)
        .enabled(login.isPresent())
        .backupCodesLeft(login.map(l -> backupCodes(l).size()).orElse(0));
  }

  /** Makes a new secret for the app. It counts only after {@link #enable}. */
  @Transactional
  public TwoStepSetup setUp(UUID userId, String password) {
    if (encryptor == null) {
      throw new ValidationException("Two-step login is not set up on this server.");
    }
    User user = users.findById(userId).orElseThrow(() -> new AuthException("User not found"));
    credentials
        .findByUserIdAndAuthProvider(userId, AuthProvider.LOCAL)
        .filter(own -> password == null || !passwords.matches(password, own.getPasswordHash()))
        .ifPresent(
            own -> {
              throw new ValidationException("The password is not right.");
            });
    TwoStepLogin login =
        logins.findForUpdateByUserId(userId).orElseGet(() -> new TwoStepLogin(userId));
    refuseWhenOn(login);

    byte[] secret = randomBytes(20);
    login.setSecret(HexFormat.of().formatHex(encryptor.encrypt(secret)));
    login.setLastUsedStep(0);
    logins.save(login);

    String letters = Totp.base32(secret);
    String link =
        "otpauth://totp/%s:%s?secret=%s&issuer=%s"
            .formatted(encoded(SHOP), encoded(user.getEmail()), letters, encoded(SHOP));
    return new TwoStepSetup().secret(letters).link(link).qrCode(qrCode(link));
  }

  /** The first code proves that the app works. The backup codes are shown only here. */
  @Transactional(noRollbackFor = WrongCodeException.class)
  public BackupCodes enable(UUID userId, String code) {
    TwoStepLogin login =
        logins
            .findForUpdateByUserId(userId)
            .orElseThrow(() -> new ValidationException("Please start again."));
    refuseWhenOn(login);
    use(login, code);

    List<String> codes =
        Stream.generate(() -> Totp.base32(randomBytes(10))).limit(BACKUP_CODES).toList();
    login.setBackupCodes(String.join(" ", codes.stream().map(TokenHasher::sha256).toList()));
    login.setEnabled(true);
    return new BackupCodes()
        .codes(codes.stream().map(c -> c.replaceAll("(.{4})(?=.)", "$1-")).toList());
  }

  @Transactional(noRollbackFor = WrongCodeException.class)
  public void disable(UUID userId, String code) {
    TwoStepLogin login =
        logins
            .findForUpdateByUserId(userId)
            .filter(TwoStepLogin::isEnabled)
            .orElseThrow(() -> new ValidationException("Two-step login is not on."));
    use(login, code);
    logins.delete(login);
  }

  /**
   * For somebody who has proved the first step. With this ticket and a code they can sign in.
   * shortcut: one open ticket for each user, a second device that signs in at the same moment takes
   * it over
   *
   * @return nothing when the user has no second step
   */
  @Transactional
  public Optional<String> ticketFor(UUID userId) {
    return logins
        .findForUpdateByUserId(userId)
        .filter(TwoStepLogin::isEnabled)
        .map(
            login -> {
              String ticket = UUID.randomUUID() + "." + UUID.randomUUID();
              login.setTicketHash(TokenHasher.sha256(ticket));
              login.setTicketExpiresAt(LocalDateTime.now().plus(TICKET_LIFE));
              return ticket;
            });
  }

  /** Uses up the ticket and the code. */
  @Transactional(noRollbackFor = WrongCodeException.class)
  public User redeem(String ticket, String code) {
    TwoStepLogin login =
        Optional.ofNullable(ticket)
            .map(TokenHasher::sha256)
            .flatMap(logins::findForUpdateByTicketHash)
            .filter(open -> open.getTicketExpiresAt().isAfter(LocalDateTime.now()))
            .orElseThrow(() -> new AuthException("Login ticket is not valid"));
    use(login, code);
    login.setTicketHash(null);
    return users
        .findById(login.getUserId())
        .filter(User::isActive)
        .orElseThrow(() -> new AuthException("Account disabled"));
  }

  private void use(TwoStepLogin login, String typed) {
    LocalDateTime now = LocalDateTime.now();
    if (login.getLockedUntil() != null && login.getLockedUntil().isAfter(now)) {
      throw new WrongCodeException("Too many wrong codes. Please wait 15 minutes.");
    }
    String code = typed == null ? "" : typed.replaceAll("[\\s-]", "").toUpperCase(Locale.ROOT);
    if (useAppCode(login, code) || useBackupCode(login, code)) {
      login.setFailedAttempts(0);
      return;
    }
    login.setFailedAttempts(login.getFailedAttempts() + 1);
    if (login.getFailedAttempts() >= MOST_WRONG_CODES) {
      login.setFailedAttempts(0);
      login.setLockedUntil(now.plus(LOCK));
    }
    throw new WrongCodeException("This code is not right. Please use the newest one.");
  }

  private boolean useAppCode(TwoStepLogin login, String code) {
    if (code.length() != 6) return false;
    byte[] secret = secretOf(login);
    OptionalLong step =
        Totp.matchingStep(secret, code, Totp.stepAt(Instant.now()), login.getLastUsedStep());
    step.ifPresent(login::setLastUsedStep);
    return step.isPresent();
  }

  /** Backup codes need no key. They are the way in when it is gone or another one. */
  private byte[] secretOf(TwoStepLogin login) {
    try {
      if (encryptor != null) {
        return encryptor.decrypt(HexFormat.of().parseHex(login.getSecret()));
      }
    } catch (IllegalStateException otherKey) {
      log.error("LOGIN_CODE_KEY is not the key that codes were set up with", otherKey);
    }
    throw new ValidationException(
        "Codes from the app do not work right now. Please use a backup code.");
  }

  private static boolean useBackupCode(TwoStepLogin login, String code) {
    List<String> left = backupCodes(login);
    if (!left.remove(TokenHasher.sha256(code))) return false;
    login.setBackupCodes(String.join(" ", left));
    return true;
  }

  private static List<String> backupCodes(TwoStepLogin login) {
    String codes = login.getBackupCodes();
    return codes == null || codes.isEmpty()
        ? new ArrayList<>()
        : new ArrayList<>(List.of(codes.split(" ")));
  }

  private static void refuseWhenOn(TwoStepLogin login) {
    if (login.isEnabled()) throw new ValidationException("Two-step login is already on.");
  }

  private byte[] randomBytes(int count) {
    byte[] bytes = new byte[count];
    random.nextBytes(bytes);
    return bytes;
  }

  private static String encoded(String text) {
    return URLEncoder.encode(text, StandardCharsets.UTF_8);
  }

  /** Drawn here, so the secret goes to no other server. */
  private static String qrCode(String text) {
    try {
      BitMatrix dots = new QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0);
      int size = dots.getWidth();
      StringBuilder svg =
          new StringBuilder("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ")
              .append("%d %d\" shape-rendering=\"crispEdges\">".formatted(size, size))
              .append("<path fill=\"#fff\" d=\"M0 0h%dv%dH0z\"/><path d=\"".formatted(size, size));
      for (int y = 0; y < size; y++) {
        for (int x = 0; x < size; x++) {
          if (dots.get(x, y)) svg.append("M%d %dh1v1h-1z".formatted(x, y));
        }
      }
      byte[] picture = svg.append("\"/></svg>").toString().getBytes(StandardCharsets.UTF_8);
      return "data:image/svg+xml;base64," + Base64.getEncoder().encodeToString(picture);
    } catch (WriterException e) {
      throw new IllegalStateException(e);
    }
  }
}
