package com.project.authservice.service;

import com.project.common.exception.DuplicateResourceException;
import com.project.common.exception.ValidationException;
import java.util.regex.Pattern;
import org.springframework.dao.DataIntegrityViolationException;

/** One number, one way to write it, so that the unique index can compare. */
final class MobileNumber {

  private static final Pattern INDIAN = Pattern.compile("(?:(?:\\+|00)?91|0)?([6-9]\\d{9})");
  private static final Pattern FOREIGN = Pattern.compile("\\+(?!91)[1-9]\\d{7,14}");

  private MobileNumber() {}

  static String normalize(String raw) {
    String digits = raw == null ? "" : raw.replaceAll("[ ()-]", "");
    var indian = INDIAN.matcher(digits);
    if (indian.matches()) return "+91" + indian.group(1);
    if (FOREIGN.matcher(digits).matches()) return digits;
    throw new ValidationException("Enter a valid mobile number");
  }

  /** What to tell the user when the database refused to save them. */
  static RuntimeException explain(DataIntegrityViolationException ex) {
    return String.valueOf(ex.getMostSpecificCause().getMessage()).contains("uq_users_phone")
        ? new DuplicateResourceException(
            "This mobile number is already in use. Please enter another one.")
        : ex;
  }
}
