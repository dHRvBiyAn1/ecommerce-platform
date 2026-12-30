package com.project.authservice.exception;

import com.project.common.exception.ValidationException;

/** The failed try must be saved, so this does not roll back. */
public class WrongCodeException extends ValidationException {
  public WrongCodeException(String message) {
    super(message);
  }
}
