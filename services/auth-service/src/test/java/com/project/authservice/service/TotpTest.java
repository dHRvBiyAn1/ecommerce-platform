package com.project.authservice.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TotpTest {
  private static final byte[] SECRET = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);

  /** The examples of RFC 6238, appendix B. They have eight digits, an app shows the last six. */
  @ParameterizedTest
  @CsvSource({
    "59, 94287082",
    "1111111109, 07081804",
    "1111111111, 14050471",
    "1234567890, 89005924",
    "2000000000, 69279037",
    "20000000000, 65353130"
  })
  void makesTheCodesOfTheStandard(long seconds, String code) {
    assertThat(Totp.code(SECRET, seconds / 30)).isEqualTo(code.substring(2));
  }

  @Test
  void acceptsOneStepEarlierOrLaterAndNoStepTwice() {
    for (long step : new long[] {99, 100, 101}) {
      assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, step), 100, 0)).hasValue(step);
    }
    assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, 98), 100, 0)).isEmpty();
    assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, 102), 100, 0)).isEmpty();
    assertThat(Totp.matchingStep(SECRET, Totp.code(SECRET, 100), 100, 100)).isEmpty();
    assertThat(Totp.matchingStep(SECRET, "", 100, 0)).isEmpty();
  }

  @Test
  void writesTheSecretAsAppsReadIt() {
    assertThat(Totp.base32(SECRET)).isEqualTo("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  }
}
