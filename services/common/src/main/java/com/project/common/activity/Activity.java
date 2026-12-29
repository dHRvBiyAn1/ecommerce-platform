package com.project.common.activity;

import com.project.common.security.CurrentUser;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.UUID;

/**
 * One entry of the activity log: who changed what, and when. The contracts call it Activity too.
 *
 * @param id given when it is saved
 */
public record Activity(
    String id,
    Instant at,
    UUID actorId,
    String actor,
    String action,
    String subject,
    String details) {

  /** By the signed-in person, or by the shop itself when nobody is signed in. */
  public static Activity now(String action, String subject, String details) {
    return new Activity(
        null,
        Instant.now(),
        CurrentUser.id().orElse(null),
        CurrentUser.email().orElse("Shop"),
        action,
        subject,
        details);
  }

  public static String money(BigDecimal amount) {
    return "₹" + amount.setScale(2, RoundingMode.HALF_UP).toPlainString();
  }
}
