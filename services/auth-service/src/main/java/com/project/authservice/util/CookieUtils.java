package com.project.authservice.util;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

public final class CookieUtils {

  public static final String REFRESH_TOKEN_COOKIE_NAME = "refresh_token";

  /** Holds Google's own id of the account, never the email address. */
  public static final String GOOGLE_ACCOUNT_COOKIE_NAME = "google_account";

  private CookieUtils() {}

  public static void addCookie(
      HttpServletResponse response, String name, String value, int maxAge, boolean secure) {
    Cookie cookie = new Cookie(name, value);
    cookie.setPath("/");
    cookie.setHttpOnly(true);
    cookie.setMaxAge(maxAge);
    cookie.setSecure(secure);
    cookie.setAttribute("SameSite", "Strict");
    response.addCookie(cookie);
  }

  public static void deleteCookie(
      HttpServletRequest request, HttpServletResponse response, String name) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) return;
    for (Cookie c : cookies) {
      if (c.getName().equals(name)) {
        response.addHeader(
            org.springframework.http.HttpHeaders.SET_COOKIE,
            org.springframework.http.ResponseCookie.from(name, "")
                .path("/")
                .maxAge(java.time.Duration.ZERO)
                .httpOnly(true)
                .secure(true)
                .sameSite("Strict")
                .build()
                .toString());
        return;
      }
    }
  }

  /** The refresh token of the browser that sent the request being handled now, or null. */
  public static String currentRefreshToken() {
    return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes current
        ? getCookieValue(current.getRequest(), REFRESH_TOKEN_COOKIE_NAME)
        : null;
  }

  public static String getCookieValue(HttpServletRequest request, String name) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) return null;
    for (Cookie c : cookies) {
      if (c.getName().equals(name)) return c.getValue();
    }
    return null;
  }
}
