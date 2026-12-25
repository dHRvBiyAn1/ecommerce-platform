package com.project.authservice.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.authservice.entity.Permission;
import com.project.authservice.entity.Role;
import com.project.authservice.entity.User;
import com.project.authservice.security.KeyManager;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import java.time.Duration;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.DefaultResourceLoader;
import org.springframework.test.util.ReflectionTestUtils;

class JwtServiceTest {

  @Test
  void anAccountWithoutTheMobileNumberItNeedsGetsNoPermissions() {
    KeyManager keyManager = new KeyManager(new DefaultResourceLoader());
    keyManager.init();
    JwtService jwtService = new JwtService(keyManager);
    ReflectionTestUtils.setField(jwtService, "issuer", "auth-service");
    ReflectionTestUtils.setField(jwtService, "jwtExpiration", 60_000L);

    for (String role : List.of("ROLE_CUSTOMER", "ROLE_SELLER", "ROLE_ADMIN")) {
      User user = userWith(role);
      Set<String> without = jwtService.getPermissionsFromToken(jwtService.generateToken(user));
      user.setPhone("+919876543210");
      Set<String> with = jwtService.getPermissionsFromToken(jwtService.generateToken(user));

      assertThat(with).containsExactly("orders:create");
      if (role.equals("ROLE_ADMIN")) assertThat(without).isEqualTo(with);
      else assertThat(without).isEmpty();
    }
  }

  private static User userWith(String roleName) {
    Permission permission = new Permission();
    permission.setName("orders:create");
    Role role = new Role();
    role.setName(roleName);
    role.setPermissions(Set.of(permission));
    User user = new User();
    user.setId(UUID.randomUUID());
    user.setRoles(Set.of(role));
    return user;
  }

  @Test
  void serviceTokenContainsIdentityScopeTypeAndUniqueIdClaims() {
    KeyManager keyManager = new KeyManager(new DefaultResourceLoader());
    keyManager.init();
    JwtService jwtService = new JwtService(keyManager);
    ReflectionTestUtils.setField(jwtService, "issuer", "auth-service");

    String token =
        jwtService.generateServiceToken(
            "order-service", Set.of("inventory.write", "coupons.read"), Duration.ofMinutes(5));

    Claims claims =
        Jwts.parser()
            .verifyWith(keyManager.getCurrentKey().getPublicKey())
            .requireIssuer("auth-service")
            .build()
            .parseSignedClaims(token)
            .getPayload();

    assertThat(claims.getSubject()).isEqualTo("order-service");
    assertThat(claims.get("token_type", String.class)).isEqualTo("service");
    assertThat(claims.get("scope", String.class)).isEqualTo("coupons.read inventory.write");
    assertThat(claims.getId()).isNotBlank();
    assertThat(claims.getExpiration().getTime() - claims.getIssuedAt().getTime())
        .isEqualTo(300_000L);
  }
}
