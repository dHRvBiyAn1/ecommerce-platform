package com.project.authservice.service;

import java.time.Instant;

/** The authenticator app of the tests. */
public final class TotpCodes {
  private static final String LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  private TotpCodes() {}

  public static String now(String secret) {
    return Totp.code(decode(secret), Totp.stepAt(Instant.now()));
  }

  /** The code that the app shows after this one. It is accepted already. */
  public static String next(String secret) {
    return Totp.code(decode(secret), Totp.stepAt(Instant.now()) + 1);
  }

  /** Six digits that no step around now has. */
  public static String wrong(String secret) {
    long now = Totp.stepAt(Instant.now());
    for (int number = 0; ; number++) {
      String code = "%06d".formatted(number);
      boolean real = false;
      for (long step = now - 3; step <= now + 3; step++) {
        real |= Totp.code(decode(secret), step).equals(code);
      }
      if (!real) return code;
    }
  }

  public static byte[] decode(String base32) {
    byte[] bytes = new byte[base32.length() * 5 / 8];
    for (int bit = 0; bit < bytes.length * 8; bit++) {
      int letter = LETTERS.indexOf(base32.charAt(bit / 5));
      if ((letter >> (4 - bit % 5) & 1) == 1) bytes[bit / 8] |= (byte) (0x80 >> bit % 8);
    }
    return bytes;
  }
}
