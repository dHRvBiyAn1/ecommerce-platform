package com.project.authservice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import com.project.authservice.entity.AuthProvider;
import com.project.authservice.entity.User;
import com.project.authservice.entity.UserCredential;
import com.project.authservice.repository.RefreshTokenRepository;
import com.project.authservice.repository.UserCredentialRepository;
import com.project.authservice.repository.UserRepository;
import com.project.authservice.service.AuthService;
import com.project.authservice.service.JwtService;
import com.project.authservice.service.TokenBlacklistService;
import com.project.authservice.service.TotpCodes;
import com.project.authservice.service.UserEventPublisher;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Two-step login as the website uses it, against a real database. */
@Testcontainers
@SpringBootTest(
    properties = {
      "spring.cloud.config.enabled=false",
      "eureka.client.enabled=false",
      "spring.jpa.hibernate.ddl-auto=validate",
      "spring.flyway.enabled=true",
      "jwt.refresh-token-expiration=60000",
      "auth.service-clients.token-ttl=PT5M",
      "auth.two-step.key=0123456789abcdef0123456789abcdef"
    })
@AutoConfigureMockMvc
class TwoStepLoginPostgresTest {
  private static final String PASSWORD = "Correct-horse-9";

  @Container
  static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine");

  @Autowired private MockMvc mockMvc;
  @Autowired private ObjectMapper json;
  @Autowired private UserRepository users;
  @Autowired private UserCredentialRepository credentials;
  @Autowired private RefreshTokenRepository refreshTokens;
  @Autowired private PasswordEncoder passwords;
  @Autowired private JwtService jwtService;
  @Autowired private AuthService authService;
  @Autowired private JdbcTemplate jdbc;
  @MockitoBean private UserEventPublisher events;
  @MockitoBean private TokenBlacklistService blacklist;

  private User user;

  @DynamicPropertySource
  static void databaseProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
  }

  @BeforeEach
  void newUser() {
    refreshTokens.deleteAll();
    credentials.deleteAll();
    users.deleteAll();
    user = new User();
    user.setEmail("seller@example.com");
    user.setDisplayName("Seller");
    user.setActive(true);
    user = users.save(user);
    UserCredential credential = new UserCredential();
    credential.setUser(user);
    credential.setAuthProvider(AuthProvider.LOCAL);
    credential.setPasswordHash(passwords.encode(PASSWORD));
    credentials.save(credential);
  }

  @Test
  void nobodyIsAskedForACodeBeforeItIsSwitchedOn() throws Exception {
    assertThat(passwordLogin().getStatus()).isEqualTo(200);
    setUp(); // started, but not confirmed with a code
    assertThat(passwordLogin().getStatus()).isEqualTo(200);
    assertThat(status())
        .contains("\"available\":true", "\"enabled\":false", "\"backupCodesLeft\":0");
  }

  @Test
  void thePasswordAloneGivesOnlyATicket() throws Exception {
    String secret = switchOn().secret();

    MockHttpServletResponse first = passwordLogin();
    assertThat(first.getStatus()).isEqualTo(202);
    assertThat(first.getCookies()).isEmpty();
    assertThat(refreshTokens.count()).isZero();
    String ticket = read(first).get("ticket").asString();
    assertThat(read(first).properties()).hasSize(1);

    // The code that switched it on is used up. The next one works, once.
    String next = TotpCodes.next(secret);
    MockHttpServletResponse second = codeLogin(ticket, next);
    assertThat(second.getStatus()).isEqualTo(200);
    assertThat(read(second).at("/data/accessToken").asString()).isNotBlank();
    assertThat(second.getCookie("refresh_token").getValue()).isNotBlank();

    assertThat(codeLogin(ticket, next).getStatus()).isEqualTo(401); // ticket is used up
    assertThat(codeLogin(ticket(), next).getStatus()).isEqualTo(400); // code is used up
  }

  @Test
  void theGoogleLoginAsksForTheCodeToo() throws Exception {
    String secret = switchOn().secret();

    var result = authService.generateTokenPairForOAuth2(user, "browser", "127.0.0.1");
    assertThat(result.getAccessToken()).isNull();
    assertThat(result.getRefreshToken()).isNull();
    assertThat(refreshTokens.count()).isZero();

    assertThat(codeLogin(result.getTicket(), TotpCodes.next(secret)).getStatus()).isEqualTo(200);
  }

  @Test
  void twoRequestsAtOnceCannotUseTheSameCode() throws Exception {
    String secret = switchOn().secret();
    String ticket = ticket();
    String code = TotpCodes.next(secret);
    Callable<Integer> attempt = () -> codeLogin(ticket, code).getStatus();
    try (var pool = Executors.newFixedThreadPool(4)) {
      List<Integer> results = new ArrayList<>();
      for (var result : pool.invokeAll(List.of(attempt, attempt, attempt, attempt))) {
        results.add(result.get());
      }
      assertThat(results).containsExactlyInAnyOrder(200, 401, 401, 401);
    }
    assertThat(refreshTokens.count()).isEqualTo(1);
  }

  @Test
  void fiveWrongCodesStopTheRightOneToo() throws Exception {
    Setup setup = switchOn();
    String ticket = ticket();
    String wrong = TotpCodes.wrong(setup.secret());
    for (int i = 0; i < 5; i++) {
      MockHttpServletResponse answer = codeLogin(ticket, wrong);
      assertThat(answer.getStatus()).isEqualTo(400);
      assertThat(answer.getContentAsString()).contains("This code is not right");
    }
    // A new ticket does not help, and a backup code neither.
    for (String code : List.of(TotpCodes.next(setup.secret()), setup.backupCodes().getFirst())) {
      MockHttpServletResponse answer = codeLogin(ticket(), code);
      assertThat(answer.getStatus()).isEqualTo(400);
      assertThat(answer.getContentAsString()).contains("Too many wrong codes");
    }

    jdbc.update("UPDATE user_mfa SET locked_until = locked_until - INTERVAL '16 minutes'");
    assertThat(codeLogin(ticket(), TotpCodes.next(setup.secret())).getStatus()).isEqualTo(200);
  }

  @Test
  void aBackupCodeWorksOnceAndAnyWayItIsTyped() throws Exception {
    Setup setup = switchOn();
    assertThat(setup.backupCodes()).hasSize(10).doesNotHaveDuplicates();
    String code = setup.backupCodes().get(3);
    assertThat(code).matches("[A-Z2-7]{4}(-[A-Z2-7]{4}){3}");

    String typed = code.toLowerCase().replace("-", " ");
    assertThat(codeLogin(ticket(), typed).getStatus()).isEqualTo(200);
    assertThat(codeLogin(ticket(), code).getStatus()).isEqualTo(400);
    assertThat(status()).contains("\"backupCodesLeft\":9");
  }

  @Test
  void anOldTicketAndABlockedUserGetNoLogin() throws Exception {
    String secret = switchOn().secret();
    String ticket = ticket();
    jdbc.update("UPDATE user_mfa SET ticket_expires_at = ticket_expires_at - INTERVAL '6 minutes'");
    assertThat(codeLogin(ticket, TotpCodes.next(secret)).getStatus()).isEqualTo(401);
    assertThat(codeLogin("made-up", TotpCodes.next(secret)).getStatus()).isEqualTo(401);
    assertThat(codeLogin(null, null).getStatus()).isEqualTo(401);

    ticket = ticket();
    jdbc.update("UPDATE users SET active = false");
    assertThat(codeLogin(ticket, TotpCodes.next(secret)).getStatus()).isEqualTo(401);
    assertThat(refreshTokens.count()).isZero();
  }

  @Test
  void switchingOnNeedsThePasswordAndACode() throws Exception {
    assertThat(send("setup", "{\"password\":\"wrong\"}").getStatus()).isEqualTo(400);
    assertThat(send("setup", "{}").getStatus()).isEqualTo(400);
    assertThat(enable("123456").getStatus()).isEqualTo(400); // nothing to confirm yet

    String secret = setUp();
    assertThat(enable(TotpCodes.wrong(secret)).getStatus()).isEqualTo(400);
    assertThat(status()).contains("\"enabled\":false");
    assertThat(enable(TotpCodes.now(secret)).getStatus()).isEqualTo(200);

    // Nobody can put another phone in its place without switching it off first.
    assertThat(send("setup", "{\"password\":\"" + PASSWORD + "\"}").getStatus()).isEqualTo(400);
  }

  @Test
  void switchingOffNeedsACode() throws Exception {
    Setup setup = switchOn();
    String wrong = "{\"code\":\"" + TotpCodes.wrong(setup.secret()) + "\"}";
    assertThat(send("disable", wrong).getStatus()).isEqualTo(400);
    assertThat(passwordLogin().getStatus()).isEqualTo(202);

    String backup = "{\"code\":\"" + setup.backupCodes().getFirst() + "\"}";
    assertThat(send("disable", backup).getStatus()).isEqualTo(204);
    assertThat(passwordLogin().getStatus()).isEqualTo(200);
  }

  @Test
  void anAccountWithoutAPasswordCanSwitchItOn() throws Exception {
    credentials.deleteAll();
    assertThat(send("setup", "{}").getStatus()).isEqualTo(200);
  }

  @Test
  void theDatabaseHoldsNeitherTheSecretNorTheCodes() throws Exception {
    Setup setup = switchOn();
    String ticket = ticket();
    String row = jdbc.queryForMap("SELECT * FROM user_mfa").toString();
    String raw = java.util.HexFormat.of().formatHex(TotpCodes.decode(setup.secret()));
    assertThat(row).doesNotContainIgnoringCase(setup.secret()).doesNotContain(raw, ticket);
    for (String code : setup.backupCodes()) {
      assertThat(row).doesNotContain(code, code.replace("-", ""));
    }
  }

  @Test
  void thePictureHoldsTheLinkForTheApp() throws Exception {
    JsonNode setup = read(send("setup", "{\"password\":\"" + PASSWORD + "\"}"));
    String link = setup.get("link").asString();
    assertThat(link)
        .isEqualTo(
            "otpauth://totp/%C3%89toile:seller%40example.com?secret="
                + setup.get("secret").asString()
                + "&issuer=%C3%89toile");
    assertThat(scan(setup.get("qrCode").asString())).isEqualTo(link);
  }

  /** Draws the picture from its squares and reads it like a phone does. */
  private static String scan(String picture) throws Exception {
    String prefix = "data:image/svg+xml;base64,";
    assertThat(picture).startsWith(prefix);
    String svg =
        new String(
            Base64.getDecoder().decode(picture.substring(prefix.length())), StandardCharsets.UTF_8);
    var box = Pattern.compile("viewBox=\"0 0 (\\d+) ").matcher(svg);
    assertThat(box.find()).isTrue();
    int scale = 4;
    int size = Integer.parseInt(box.group(1)) * scale;
    int[] pixels = new int[size * size];
    Arrays.fill(pixels, 0xFFFFFF);
    var dot = Pattern.compile("M(\\d+) (\\d+)h1v1h-1z").matcher(svg);
    while (dot.find()) {
      int left = Integer.parseInt(dot.group(1)) * scale;
      int top = Integer.parseInt(dot.group(2)) * scale;
      for (int y = top; y < top + scale; y++) {
        Arrays.fill(pixels, y * size + left, y * size + left + scale, 0);
      }
    }
    var image = new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(size, size, pixels)));
    return new QRCodeReader().decode(image).getText();
  }

  private record Setup(String secret, List<String> backupCodes) {}

  private Setup switchOn() throws Exception {
    String secret = setUp();
    MockHttpServletResponse answer = enable(TotpCodes.now(secret));
    assertThat(answer.getStatus()).isEqualTo(200);
    List<String> codes = new ArrayList<>();
    read(answer).get("codes").forEach(code -> codes.add(code.asString()));
    return new Setup(secret, codes);
  }

  private String setUp() throws Exception {
    MockHttpServletResponse answer = send("setup", "{\"password\":\"" + PASSWORD + "\"}");
    assertThat(answer.getStatus()).isEqualTo(200);
    return read(answer).get("secret").asString();
  }

  private MockHttpServletResponse enable(String code) throws Exception {
    return send("enable", "{\"code\":\"" + code + "\"}");
  }

  private MockHttpServletResponse send(String what, String body) throws Exception {
    return mockMvc
        .perform(
            post("/api/user/two-step/" + what)
                .header("Authorization", "Bearer " + jwtService.generateToken(user))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andReturn()
        .getResponse();
  }

  private String status() throws Exception {
    return mockMvc
        .perform(
            get("/api/user/two-step")
                .header("Authorization", "Bearer " + jwtService.generateToken(user)))
        .andReturn()
        .getResponse()
        .getContentAsString();
  }

  private String ticket() throws Exception {
    return read(passwordLogin()).get("ticket").asString();
  }

  private MockHttpServletResponse passwordLogin() throws Exception {
    return mockMvc
        .perform(
            post("/api/auth/token")
                .param("grant_type", "password")
                .param("email", user.getEmail())
                .param("password", PASSWORD))
        .andReturn()
        .getResponse();
  }

  private MockHttpServletResponse codeLogin(String ticket, String code) throws Exception {
    var request = post("/api/auth/token").param("grant_type", "login_code");
    if (ticket != null) request.param("ticket", ticket).param("code", code);
    return mockMvc.perform(request).andReturn().getResponse();
  }

  private JsonNode read(MockHttpServletResponse response) throws Exception {
    return json.readTree(response.getContentAsString());
  }
}
