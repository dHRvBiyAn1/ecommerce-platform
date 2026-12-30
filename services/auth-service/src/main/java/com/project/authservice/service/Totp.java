package com.project.authservice.service;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.OptionalLong;
import java.util.stream.LongStream;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/** The codes of an authenticator app (RFC 6238): six digits, new ones every 30 seconds. */
final class Totp {
  private static final String LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  private Totp() {}

  static long stepAt(Instant time) {
    return time.getEpochSecond() / 30;
  }

  static String code(byte[] secret, long step) {
    try {
      Mac mac = Mac.getInstance("HmacSHA1");
      mac.init(new SecretKeySpec(secret, "HmacSHA1"));
      byte[] hash = mac.doFinal(ByteBuffer.allocate(Long.BYTES).putLong(step).array());
      int start = hash[hash.length - 1] & 0xF;
      int number = ByteBuffer.wrap(hash, start, Integer.BYTES).getInt() & Integer.MAX_VALUE;
      return "%06d".formatted(number % 1_000_000);
    } catch (GeneralSecurityException e) {
      throw new IllegalStateException(e);
    }
  }

  /**
   * The step that a code belongs to. The clock of a phone may be a little wrong, so the step before
   * and the step after count too. A step up to the last used one never counts.
   */
  static OptionalLong matchingStep(byte[] secret, String code, long now, long lastUsed) {
    byte[] typed = code.getBytes(StandardCharsets.UTF_8);
    return LongStream.rangeClosed(now - 1, now + 1)
        .filter(step -> step > lastUsed)
        .filter(
            step ->
                MessageDigest.isEqual(typed, code(secret, step).getBytes(StandardCharsets.UTF_8)))
        .findFirst();
  }

  /** Five bits for each letter. The number of bits must be a multiple of five. */
  static String base32(byte[] bytes) {
    StringBuilder text = new StringBuilder();
    for (int bit = 0; bit < bytes.length * 8; bit += 5) {
      int letter = 0;
      for (int i = bit; i < bit + 5; i++) {
        letter = letter << 1 | (bytes[i / 8] >> (7 - i % 8) & 1);
      }
      text.append(LETTERS.charAt(letter));
    }
    return text.toString();
  }
}
