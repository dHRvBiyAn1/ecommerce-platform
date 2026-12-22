package com.project.common.logging;

import java.util.regex.Pattern;
import org.springframework.boot.json.JsonWriter;
import org.springframework.boot.logging.structured.StructuredLoggingJsonMembersCustomizer;

/** Hides email addresses everywhere in the JSON logs, including error messages. */
public class EmailMaskingCustomizer implements StructuredLoggingJsonMembersCustomizer<Object> {
  private static final Pattern EMAIL =
      Pattern.compile("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");

  @Override
  public void customize(JsonWriter.Members<Object> members) {
    members.applyingValueProcessor(
        JsonWriter.ValueProcessor.of(String.class, EmailMaskingCustomizer::mask));
  }

  static String mask(String text) {
    return text == null || text.indexOf('@') < 0 ? text : EMAIL.matcher(text).replaceAll("[email]");
  }
}
