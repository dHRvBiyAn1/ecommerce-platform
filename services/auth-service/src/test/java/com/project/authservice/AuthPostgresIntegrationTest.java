package com.project.authservice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.project.authservice.entity.RefreshToken;
import com.project.authservice.entity.User;
import com.project.authservice.repository.RefreshTokenRepository;
import com.project.authservice.repository.UserRepository;
import com.project.authservice.service.JwtService;
import com.project.authservice.service.TokenBlacklistService;
import com.project.authservice.service.UserEventPublisher;
import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.assertj.core.groups.Tuple;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Testcontainers
@SpringBootTest(
    properties = {
      "spring.cloud.config.enabled=false",
      "eureka.client.enabled=false",
      "spring.jpa.hibernate.ddl-auto=validate",
      "spring.flyway.enabled=true",
      "jwt.refresh-token-expiration=60000",
      "auth.service-clients.token-ttl=PT5M",
      "auth.service-clients.clients.cart-service.secret=cart-secret",
      "auth.service-clients.clients.cart-service.allowed-scopes[0]=coupons.read"
    })
@AutoConfigureMockMvc
class AuthPostgresIntegrationTest {

  private static final String DB_APPLICATION_NAME = "task25-refresh-concurrency";

  @Container
  static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:16-alpine");

  @Autowired private MockMvc mockMvc;

  @Autowired private ObjectMapper objectMapper;

  @Autowired private UserRepository userRepository;

  @Autowired private RefreshTokenRepository refreshTokenRepository;

  @Autowired private JwtService jwtService;

  @Autowired private DataSource dataSource;

  @Autowired private ActivityLog activity;

  @MockitoBean private UserEventPublisher userEventPublisher;

  @MockitoBean private TokenBlacklistService tokenBlacklistService;

  @DynamicPropertySource
  static void databaseProperties(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
    registry.add(
        "spring.datasource.hikari.connection-init-sql",
        () -> "SET application_name = '" + DB_APPLICATION_NAME + "'");
  }

  @BeforeEach
  void cleanDatabase() {
    refreshTokenRepository.deleteAll();
    userRepository.deleteAll();
  }

  @Test
  void concurrentRefreshRotationAllowsOneWinnerForSingleRefreshToken() throws Exception {
    String rawRefresh = "refresh-token." + UUID.randomUUID();
    RefreshToken refreshToken = new RefreshToken();
    refreshToken.setUser(userRepository.save(user("refresh@example.com")));
    refreshToken.setTokenHash(sha256(rawRefresh));
    refreshToken.setExpiryDate(LocalDateTime.now().plusMinutes(5));
    refreshToken.setFamilyId(UUID.randomUUID());
    refreshTokenRepository.save(refreshToken);

    var executor = Executors.newFixedThreadPool(2);
    try (Connection lockConnection = dataSource.getConnection()) {
      lockConnection.setAutoCommit(false);
      lockRefreshToken(lockConnection, refreshToken.getId());

      List<Future<MvcResult>> results =
          List.of(
              executor.submit(refreshAttempt(rawRefresh)),
              executor.submit(refreshAttempt(rawRefresh)));
      awaitRefreshLockWaiters();
      lockConnection.commit();

      List<MvcResult> responses = results.stream().map(this::get).toList();
      List<Integer> statuses =
          responses.stream().map(result -> result.getResponse().getStatus()).toList();

      assertThat(statuses).containsExactlyInAnyOrder(200, 403);
      MvcResult loser =
          responses.stream()
              .filter(result -> result.getResponse().getStatus() == 403)
              .findFirst()
              .orElseThrow();
      JsonNode loserBody = objectMapper.readTree(loser.getResponse().getContentAsString());
      assertThat(loserBody.get("code").asText()).isEqualTo("FORBIDDEN");
      assertThat(loserBody.get("message").asText()).isEqualTo("Request could not be processed");
      assertPersistedRefreshLineage(refreshToken.getId(), refreshToken.getFamilyId());
    } finally {
      executor.shutdownNow();
      try {
        assertThat(executor.awaitTermination(5, TimeUnit.SECONDS))
            .as("refresh request workers must terminate")
            .isTrue();
      } catch (InterruptedException interrupted) {
        Thread.currentThread().interrupt();
        throw interrupted;
      }
    }
  }

  @Autowired private com.project.authservice.repository.UserNoteRepository notes;

  @Test
  void adminsKeepNotesAboutACustomerAndCustomersCannotReadThem() throws Exception {
    User team = user("team@example.com");
    team.setDisplayName("Tess");
    UUID admin = userRepository.save(team).getId();
    UUID customer = userRepository.save(user("customer@example.com")).getId();
    String url = "/api/admin/users/" + customer + "/notes";
    var asAdmin = signedIn(admin, "admin:users:read", "admin:users:write");

    mockMvc
        .perform(note(url, "Call before delivery").with(asAdmin))
        .andExpect(status().isCreated());
    mockMvc.perform(note(url, "").with(asAdmin)).andExpect(status().isBadRequest());
    mockMvc
        .perform(note("/api/admin/users/" + UUID.randomUUID() + "/notes", "x").with(asAdmin))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(MockMvcRequestBuilders.get(url).with(signedIn(customer)))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(MockMvcRequestBuilders.get(url).with(asAdmin))
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].authorName").value("Tess"))
        .andExpect(jsonPath("$[0].text").value("Call before delivery"));

    String id = notes.findByUserIdOrderByCreatedAtDesc(customer).getFirst().getId().toString();
    mockMvc
        .perform(
            MockMvcRequestBuilders.delete("/api/admin/users/" + admin + "/notes/" + id)
                .with(asAdmin))
        .andExpect(status().isNoContent());
    assertThat(notes.count()).as("a note of somebody else stays").isEqualTo(1);
    mockMvc
        .perform(MockMvcRequestBuilders.delete(url + "/" + id).with(asAdmin))
        .andExpect(status().isNoContent());
    assertThat(notes.count()).isZero();
  }

  @Test
  void anEmptyPhoneNumberRemovesIt() throws Exception {
    User customer = user("customer@example.com");
    customer.setPhone("+1 555 0100");
    UUID id = userRepository.save(customer).getId();
    var asAdmin = signedIn(UUID.randomUUID(), "admin:users:write");

    for (String[] change : new String[][] {{"{}", "+1 555 0100"}, {"{\"phone\":\"\"}", null}}) {
      mockMvc
          .perform(
              MockMvcRequestBuilders.put("/api/admin/users/" + id)
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(change[0])
                  .with(asAdmin))
          .andExpect(status().isOk());
      assertThat(userRepository.findById(id).orElseThrow().getPhone()).isEqualTo(change[1]);
    }
  }

  @Autowired private com.project.authservice.service.LoginSessionService loginSessions;

  @Autowired private com.project.authservice.repository.RoleRepository roles;

  @Autowired private com.project.authservice.repository.PermissionRepository permissions;

  @BeforeEach
  void customersMayOrder() {
    if (roles.findByName("ROLE_CUSTOMER").isPresent()) return;
    var order = new com.project.authservice.entity.Permission();
    order.setName("orders:create");
    var customer = new com.project.authservice.entity.Role();
    customer.setName("ROLE_CUSTOMER");
    customer.setPermissions(new HashSet<>(Set.of(permissions.save(order))));
    roles.save(customer);
  }

  @Test
  void aBlockedUserCannotRenewALogin() throws Exception {
    User customer = userRepository.save(user("blocked@example.com"));
    login(customer, "phone-token");
    mockMvc
        .perform(
            MockMvcRequestBuilders.put("/api/admin/users/" + customer.getId() + "/active")
                .param("active", "false")
                .with(
                    signedIn(
                        userRepository.save(user("boss@example.com")).getId(),
                        "admin:users:write")))
        .andExpect(status().isOk());
    assertThat(refreshAttempt("phone-token").call().getResponse().getStatus()).isEqualTo(403);

    // Also when the login itself was not ended, for example one that began at the same moment.
    login(customer, "late-token");
    assertThat(refreshAttempt("late-token").call().getResponse().getStatus()).isEqualTo(403);
    assertThat(loginSessions.list(customer.getId(), null)).isEmpty();
  }

  @Test
  void usersSeeAndEndOnlyTheirOwnLogins() throws Exception {
    User ada = userRepository.save(user("ada@example.com"));
    User bob = userRepository.save(user("bob@example.com"));
    login(ada, "ada-laptop");
    login(ada, "ada-phone");
    login(ada, "ada-tablet");
    UUID bobs = login(bob, "bob-laptop");
    var laptop = new jakarta.servlet.http.Cookie("refresh_token", "ada-laptop");

    MvcResult list =
        mockMvc
            .perform(
                MockMvcRequestBuilders.get("/api/user/sessions")
                    .with(signedIn(ada.getId()))
                    .cookie(laptop))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.length()").value(3))
            .andExpect(jsonPath("$[?(@.current == true)].userAgent").value("ada-laptop"))
            .andReturn();
    assertThat(list.getResponse().getContentAsString()).doesNotContain(sha256("ada-laptop"));

    mockMvc
        .perform(
            MockMvcRequestBuilders.delete("/api/user/sessions/" + bobs).with(signedIn(ada.getId())))
        .andExpect(status().isNoContent());
    assertThat(browsers(bob)).containsExactly("bob-laptop");

    UUID phone =
        loginSessions.list(ada.getId(), "ada-phone").stream()
            .filter(s -> s.getCurrent())
            .findFirst()
            .orElseThrow()
            .getId();
    mockMvc
        .perform(
            MockMvcRequestBuilders.delete("/api/user/sessions/" + phone)
                .with(signedIn(ada.getId())))
        .andExpect(status().isNoContent());
    assertThat(browsers(ada)).containsExactlyInAnyOrder("ada-laptop", "ada-tablet");
    mockMvc
        .perform(
            MockMvcRequestBuilders.delete("/api/user/sessions")
                .with(signedIn(ada.getId()))
                .cookie(laptop))
        .andExpect(status().isNoContent());
    assertThat(browsers(ada)).containsExactly("ada-laptop");
    assertThat(browsers(bob)).containsExactly("bob-laptop");
    assertThat(refreshAttempt("ada-tablet").call().getResponse().getStatus()).isEqualTo(403);
    assertThat(refreshAttempt("ada-laptop").call().getResponse().getStatus()).isEqualTo(200);
  }

  @Test
  void onlyAdminsSeeAndEndTheLoginsOfAnotherUser() throws Exception {
    User ada = userRepository.save(user("ada@example.com"));
    UUID laptop = login(ada, "ada-laptop");
    login(ada, "ada-phone");
    login(ada, "ada-tablet");
    String url = "/api/admin/users/" + ada.getId() + "/sessions";
    var customer = signedIn(UUID.randomUUID());
    var admin = signedIn(UUID.randomUUID(), "admin:users:read", "admin:users:write");

    for (var request :
        List.of(
            MockMvcRequestBuilders.get(url),
            MockMvcRequestBuilders.delete(url),
            MockMvcRequestBuilders.delete(url + "/" + laptop))) {
      mockMvc.perform(request.with(customer)).andExpect(status().isForbidden());
    }
    mockMvc
        .perform(MockMvcRequestBuilders.get(url).with(admin))
        .andExpect(jsonPath("$.length()").value(3));
    mockMvc
        .perform(MockMvcRequestBuilders.delete(url + "/" + laptop).with(admin))
        .andExpect(status().isNoContent());
    assertThat(browsers(ada)).containsExactlyInAnyOrder("ada-phone", "ada-tablet");
    mockMvc
        .perform(MockMvcRequestBuilders.delete(url).with(admin))
        .andExpect(status().isNoContent());
    assertThat(browsers(ada)).isEmpty();
  }

  @Test
  void endingALoginAlsoEndsTheTokenOfARenewalThatRunsAtTheSameMoment() throws Exception {
    User ada = userRepository.save(user("ada@example.com"));
    UUID family = login(ada, "ada-laptop");
    var executor = Executors.newSingleThreadExecutor();
    try (Connection renewal = dataSource.getConnection()) {
      renewal.setAutoCommit(false);
      try (var sql = renewal.createStatement()) {
        sql.execute("UPDATE refresh_tokens SET revoked = true");
        sql.execute(
            "INSERT INTO refresh_tokens (user_id, token_hash, expiry_date, family_id) SELECT"
                + " user_id, 'renewed', expiry_date, family_id FROM refresh_tokens");
      }
      Future<?> end = executor.submit(() -> loginSessions.end(ada.getId(), family));
      awaitLockWaiter();
      renewal.commit();
      end.get(5, TimeUnit.SECONDS);
    } finally {
      executor.shutdownNow();
    }
    assertThat(browsers(ada)).isEmpty();
  }

  @Test
  void expiredLoginsAreDeletedAndOthersStay() {
    User ada = userRepository.save(user("ada@example.com"));
    login(ada, "new");
    login(ada, "old");
    RefreshToken old = refreshTokenRepository.findByTokenHash(sha256("old")).orElseThrow();
    old.setExpiryDate(LocalDateTime.now().minusMinutes(1));
    refreshTokenRepository.save(old);

    loginSessions.deleteExpired();

    assertThat(refreshTokenRepository.findAll())
        .extracting(RefreshToken::getTokenHash)
        .containsExactly(sha256("new"));
  }

  @Test
  void twoAccountsCannotHaveOneNumberHoweverItIsWritten() throws Exception {
    User ada = user("ada@example.com");
    ada.setPhone("+919876543210");
    userRepository.save(ada);
    UUID bob = userRepository.save(user("bob@example.com")).getId();

    for (String same :
        List.of("98765 43210", "+91 98765-43210", "0091 9876543210", "09876543210")) {
      mockMvc
          .perform(phone(bob, same))
          .andExpect(status().isConflict())
          .andExpect(
              jsonPath("$.message")
                  .value("This mobile number is already in use. Please enter another one."));
    }
    mockMvc.perform(phone(bob, "12345 67890")).andExpect(status().isBadRequest());
    mockMvc
        .perform(register("cy@example.com", "9876543210"))
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.message")
                .value("This mobile number is already in use. Please enter another one."));
    assertThat(userRepository.findByEmail("cy@example.com")).isEmpty();
    mockMvc
        .perform(phone(bob, "98765 43211"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.phone").value("+919876543211"));
  }

  @Test
  void onlyOneOfTwoAccountsGetsANumberThatBothSaveAtTheSameMoment() throws Exception {
    UUID ada = userRepository.save(user("ada@example.com")).getId();
    UUID bob = userRepository.save(user("bob@example.com")).getId();
    var together = new java.util.concurrent.CyclicBarrier(2);
    var executor = Executors.newFixedThreadPool(2);
    try {
      List<Future<Integer>> results =
          java.util.stream.Stream.of(ada, bob)
              .map(
                  id ->
                      executor.submit(
                          () -> {
                            together.await(5, TimeUnit.SECONDS);
                            return mockMvc
                                .perform(phone(id, "9876543210"))
                                .andReturn()
                                .getResponse()
                                .getStatus();
                          }))
              .toList();
      assertThat(
              List.of(
                  results.get(0).get(10, TimeUnit.SECONDS),
                  results.get(1).get(10, TimeUnit.SECONDS)))
          .containsExactlyInAnyOrder(200, 409);
    } finally {
      executor.shutdownNow();
    }
  }

  @Test
  void customersNeedAMobileNumberAndOnlyAnAdminCanTakeItAway() throws Exception {
    mockMvc.perform(register("ada@example.com", "98765 43210")).andExpect(status().isCreated());
    UUID ada = userRepository.findByEmail("ada@example.com").orElseThrow().getId();
    mockMvc.perform(phone(ada, "")).andExpect(status().isBadRequest());
    assertThat(jwtService.getPermissionsFromToken(tokenOf(ada))).contains("orders:create");

    mockMvc
        .perform(
            MockMvcRequestBuilders.put("/api/admin/users/" + ada)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"\"}")
                .with(signedIn(UUID.randomUUID(), "admin:users:write")))
        .andExpect(status().isOk());
    String token = tokenOf(ada);
    assertThat(jwtService.getPermissionsFromToken(token)).isEmpty();
    assertThat(jwtPayload(token).get("phone_missing").asBoolean()).isTrue();

    // The page that asks for the number still works with this token.
    mockMvc
        .perform(
            MockMvcRequestBuilders.get("/api/user/profile")
                .header("Authorization", "Bearer " + token))
        .andExpect(status().isOk());
    mockMvc
        .perform(
            MockMvcRequestBuilders.post("/api/user/seller-application")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"businessName":"Acme","contactPhone":"9876543210","pickupAddress":{
                     "fullName":"Ada","phone":"9876543210","street":"1 Main St","city":"Pune",
                     "state":"MH","zipCode":"411001","country":"IN"}}
                    """))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("Add your mobile number first"));
    mockMvc
        .perform(
            MockMvcRequestBuilders.put("/api/user/profile")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"phone\":\"98765 43210\"}"))
        .andExpect(status().isOk());
    assertThat(jwtService.getPermissionsFromToken(tokenOf(ada))).contains("orders:create");
  }

  @Test
  void theMigrationCleansOldNumbersBeforeItMakesThemUnique() throws Exception {
    var flyway =
        org.flywaydb.core.Flyway.configure()
            // Not from the pool: V6 leaves a temporary function in the connection it ran in.
            .dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
            .schemas("old_numbers")
            .locations("classpath:db/migration");
    flyway.target("5").load().migrate();
    try (Connection connection = dataSource.getConnection();
        var sql = connection.createStatement()) {
      sql.execute(
          """
          INSERT INTO old_numbers.users (email, phone, created_at) VALUES
            ('first', '98765 43210', '2026-01-01'), ('second', '+91 98765-43210', '2026-01-02'),
            ('third', '09876543210', '2026-01-02'), ('foreign', '+1 (555) 010-0100', '2026-01-03'),
            ('wrong', '12345', '2026-01-04'), ('blank', '', '2026-01-05'), ('none', NULL, now())
          """);
      flyway.target("latest").load().migrate();
      try (var rows =
          sql.executeQuery(
              "SELECT email || '=' || phone FROM old_numbers.users WHERE phone IS NOT NULL"
                  + " ORDER BY created_at")) {
        List<String> kept = new java.util.ArrayList<>();
        while (rows.next()) kept.add(rows.getString(1));
        assertThat(kept).containsExactly("first=+919876543210", "foreign=+15550100100");
      }
    }
  }

  private UUID login(User user, String token) {
    RefreshToken refreshToken = new RefreshToken();
    refreshToken.setUser(user);
    refreshToken.setTokenHash(sha256(token));
    refreshToken.setUserAgent(token);
    refreshToken.setExpiryDate(LocalDateTime.now().plusMinutes(5));
    refreshToken.setFamilyId(UUID.randomUUID());
    return refreshTokenRepository.save(refreshToken).getFamilyId();
  }

  private List<String> browsers(User user) {
    return loginSessions.list(user.getId(), null).stream().map(s -> s.getUserAgent()).toList();
  }

  private String tokenOf(UUID id) {
    return jwtService.generateToken(userRepository.findById(id).orElseThrow());
  }

  private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder phone(
      UUID user, String number) {
    return MockMvcRequestBuilders.put("/api/user/profile")
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"phone\":\"" + number + "\"}")
        .with(signedIn(user));
  }

  private org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder register(
      String email, String number) {
    return post("/api/auth/register")
        .contentType(MediaType.APPLICATION_JSON)
        .content(
            """
            {"email":"%s","password":"ValidPass123","displayName":"Somebody","phone":"%s"}
            """
                .formatted(email, number));
  }

  @Test
  void everyChangeOfAnAccountLeavesOneEntry() throws Exception {
    JdbcTemplate jdbc = new JdbcTemplate(dataSource);
    jdbc.update("DELETE FROM auth_activity");
    jdbc.update("INSERT INTO permissions (name) VALUES ('test:read'), ('test:write')");
    jdbc.update("INSERT INTO roles (name) VALUES ('ROLE_AIDE')");
    UUID boss = userRepository.save(user("boss@example.com")).getId();
    UUID anna = userRepository.save(user("anna@example.com")).getId();
    var asAdmin = signedIn(boss, "admin:users:write", "admin:roles:write", "audit:read");

    String newRole = "{\"name\":\"ROLE_HELPER\"}";
    mockMvc
        .perform(json(post("/api/admin/roles"), newRole).with(asAdmin))
        .andExpect(status().isCreated());
    mockMvc
        .perform(json(post("/api/admin/roles"), newRole).with(asAdmin))
        .andExpect(status().isConflict());
    String role =
        "/api/admin/roles/"
            + jdbc.queryForObject("SELECT id FROM roles WHERE name = 'ROLE_HELPER'", UUID.class);
    String account = "/api/admin/users/" + anna;
    for (String[] change :
        new String[][] {
          {role + "/permissions", "{\"permissions\":[\"test:read\"]}"},
          {role + "/permissions", "{\"permissions\":[\"test:read\"]}"}, // nothing is different
          {role + "/permissions", "{\"permissions\":[\"test:write\"]}"},
          {account + "/roles", "{\"roles\":[\"ROLE_HELPER\"]}"},
          {account + "/roles", "{\"roles\":[\"ROLE_HELPER\"]}"},
          {account + "/roles", "{\"roles\":[\"ROLE_HELPER\",\"ROLE_AIDE\"]}"},
          {account + "/active?active=false", ""},
          {account + "/active?active=false", ""},
          {account + "/active?active=true", ""}
        }) {
      mockMvc.perform(json(put(change[0]), change[1]).with(asAdmin)).andExpect(status().isOk());
    }
    mockMvc.perform(delete(role).with(asAdmin)).andExpect(status().isNoContent());

    assertThat(activity.before(null))
        .allSatisfy(
            entry -> {
              assertThat(entry.actorId()).isEqualTo(boss);
              assertThat(entry.actor()).isEqualTo("boss@example.com");
            })
        .extracting(Activity::action, Activity::subject, Activity::details)
        .containsExactly(
            Tuple.tuple("Role deleted", "ROLE_HELPER", null),
            Tuple.tuple("Account unblocked", "anna@example.com", null),
            Tuple.tuple("Account blocked", "anna@example.com", null),
            Tuple.tuple(
                "Roles changed", "anna@example.com", "ROLE_HELPER → ROLE_AIDE, ROLE_HELPER"),
            Tuple.tuple("Roles changed", "anna@example.com", "none → ROLE_HELPER"),
            Tuple.tuple("Permissions changed", "ROLE_HELPER", "test:read → test:write"),
            Tuple.tuple("Permissions changed", "ROLE_HELPER", "none → test:read"),
            Tuple.tuple("Role created", "ROLE_HELPER", null));

    String log = "/api/admin/activity";
    mockMvc.perform(MockMvcRequestBuilders.get(log)).andExpect(status().isForbidden());
    mockMvc
        .perform(MockMvcRequestBuilders.get(log).with(signedIn(boss, "ROLE_ADMIN")))
        .andExpect(status().isForbidden());
    mockMvc
        .perform(MockMvcRequestBuilders.get(log).param("before", "x").with(asAdmin))
        .andExpect(status().isBadRequest());
    mockMvc
        .perform(MockMvcRequestBuilders.get(log).with(asAdmin))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(8))
        .andExpect(jsonPath("$[0].action").value("Role deleted"));
  }

  @Test
  void twoAdminsWhoApproveOneSellerLeaveOneEntry() throws Exception {
    JdbcTemplate jdbc = new JdbcTemplate(dataSource);
    jdbc.update("DELETE FROM auth_activity");
    jdbc.update("INSERT INTO roles (name) VALUES ('ROLE_SELLER') ON CONFLICT DO NOTHING");
    var asAdmin =
        signedIn(userRepository.save(user("boss@example.com")).getId(), "admin:users:write");
    UUID shop = application(jdbc, "Anna Lamps");
    Callable<Integer> approve =
        () ->
            mockMvc
                .perform(put("/api/admin/seller-applications/" + shop + "/approve").with(asAdmin))
                .andReturn()
                .getResponse()
                .getStatus();
    var executor = Executors.newFixedThreadPool(2);
    try (Connection lock = dataSource.getConnection()) {
      lock.setAutoCommit(false);
      lock.createStatement()
          .execute("SELECT 1 FROM seller_applications WHERE id = '" + shop + "' FOR UPDATE");
      var answers = List.of(executor.submit(approve), executor.submit(approve));
      awaitLockWaiter();
      lock.rollback();
      for (var answer : answers) assertThat(answer.get(10, TimeUnit.SECONDS)).isEqualTo(200);
    } finally {
      executor.shutdownNow();
    }
    mockMvc
        .perform(
            json(
                    put(
                        "/api/admin/seller-applications/"
                            + application(jdbc, "Ben Bags")
                            + "/reject"),
                    "{\"reason\":\"No papers\"}")
                .with(asAdmin))
        .andExpect(status().isOk());

    assertThat(activity.before(null))
        .extracting(Activity::actor, Activity::action, Activity::subject, Activity::details)
        .containsExactly(
            Tuple.tuple("boss@example.com", "Seller refused", "Ben Bags", "No papers"),
            Tuple.tuple("boss@example.com", "Seller approved", "Anna Lamps", null));
  }

  private UUID application(JdbcTemplate jdbc, String shop) {
    UUID owner = userRepository.save(user(UUID.randomUUID() + "@example.com")).getId();
    return jdbc.queryForObject(
        "INSERT INTO seller_applications (id, user_id, status, business_name, contact_phone,"
            + " pickup_street, pickup_city, pickup_state, pickup_zip_code, pickup_country)"
            + " VALUES (gen_random_uuid(), ?, 'PENDING', ?, '1', 's', 'c', 's', 'z', 'IN')"
            + " RETURNING id",
        UUID.class,
        owner,
        shop);
  }

  private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder json(
      org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request,
      String body) {
    return request.contentType(MediaType.APPLICATION_JSON).content(body);
  }

  /** Waits until a request waits for the row that this test has locked. */
  private void awaitLockWaiter() throws Exception {
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
    try (Connection observation = dataSource.getConnection();
        var sql = observation.createStatement()) {
      while (System.nanoTime() < deadline) {
        try (var rows =
            sql.executeQuery(
                "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'")) {
          rows.next();
          if (rows.getInt(1) > 0) return;
        }
        Thread.sleep(10);
      }
    }
    throw new AssertionError("Nothing waited for the locked login");
  }

  private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder note(
      String url, String text) {
    return post(url).contentType(MediaType.APPLICATION_JSON).content("{\"text\":\"" + text + "\"}");
  }

  private static org.springframework.test.web.servlet.request.RequestPostProcessor signedIn(
      UUID user, String... permissions) {
    return org.springframework.security.test.web.servlet.request
        .SecurityMockMvcRequestPostProcessors.authentication(
        new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
            user.toString(),
            null,
            org.springframework.security.core.authority.AuthorityUtils.createAuthorityList(
                permissions)));
  }

  @Test
  void configuredClientCredentialsTokenEndpointIssuesRequestedScopeToken() throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/auth/token")
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .param("grant_type", "client_credentials")
                    .param("client_id", "cart-service")
                    .param("client_secret", "cart-secret")
                    .param("scope", "coupons.read"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.token_type").value("Bearer"))
            .andExpect(jsonPath("$.expires_in").value(300))
            .andExpect(jsonPath("$.scope").value("coupons.read"))
            .andReturn();

    JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
    String token = body.get("access_token").asText();
    assertThat(jwtService.validateToken(token)).isTrue();
    JsonNode payload = jwtPayload(token);
    assertThat(payload.get("sub").asText()).isEqualTo("cart-service");
    assertThat(payload.get("token_type").asText()).isEqualTo("service");
    assertThat(payload.get("scope").asText()).isEqualTo("coupons.read");
  }

  @Test
  void clientCredentialsTokenEndpointRejectsInvalidSecret() throws Exception {
    mockMvc
        .perform(
            post("/api/auth/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .param("grant_type", "client_credentials")
                .param("client_id", "cart-service")
                .param("client_secret", "wrong-secret")
                .param("scope", "coupons.read"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.error").value("invalid_client"));
  }

  private Callable<MvcResult> refreshAttempt(String rawRefresh) {
    return () -> {
      return mockMvc
          .perform(
              post("/api/auth/token")
                  .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                  .param("grant_type", "refresh_token")
                  .cookie(new jakarta.servlet.http.Cookie("refresh_token", rawRefresh)))
          .andReturn();
    };
  }

  private void lockRefreshToken(Connection connection, UUID refreshTokenId) throws SQLException {
    try (PreparedStatement statement =
        connection.prepareStatement("SELECT id FROM refresh_tokens WHERE id = ? FOR UPDATE")) {
      statement.setObject(1, refreshTokenId);
      try (var rows = statement.executeQuery()) {
        assertThat(rows.next()).isTrue();
      }
    }
  }

  private void awaitRefreshLockWaiters() throws SQLException {
    long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(10);
    try (Connection observation = dataSource.getConnection();
        PreparedStatement statement =
            observation.prepareStatement(
                """
                     SELECT pid
                     FROM pg_stat_activity
                     WHERE application_name = ?
                       AND pid <> pg_backend_pid()
                       AND wait_event_type = 'Lock'
                       AND state = 'active'
                       AND query ILIKE '%refresh_tokens%'
                       AND query ILIKE '%for%no%key%update%'
                     ORDER BY pid
                     """)) {
      statement.setString(1, DB_APPLICATION_NAME);
      while (System.nanoTime() < deadline) {
        Set<Integer> waiterPids = new HashSet<>();
        try (var rows = statement.executeQuery()) {
          while (rows.next()) waiterPids.add(rows.getInt("pid"));
        }
        if (waiterPids.size() == 2) return;
        Thread.yield();
      }
    }
    throw new AssertionError(
        "Both tagged refresh sessions did not wait on the refresh-token row lock");
  }

  private void assertPersistedRefreshLineage(UUID originalTokenId, UUID familyId)
      throws SQLException {
    try (Connection connection = dataSource.getConnection();
        PreparedStatement original =
            connection.prepareStatement("SELECT revoked FROM refresh_tokens WHERE id = ?");
        PreparedStatement family =
            connection.prepareStatement("SELECT count(*) FROM refresh_tokens WHERE family_id = ?");
        PreparedStatement replacements =
            connection.prepareStatement(
                "SELECT count(*) FROM refresh_tokens WHERE family_id = ? AND id <> ?");
        PreparedStatement revokedFamilyTokens =
            connection.prepareStatement(
                "SELECT count(*) FROM refresh_tokens WHERE family_id = ? AND revoked = true")) {
      original.setObject(1, originalTokenId);
      try (var rows = original.executeQuery()) {
        assertThat(rows.next()).isTrue();
        assertThat(rows.getBoolean("revoked")).isTrue();
      }

      family.setObject(1, familyId);
      replacements.setObject(1, familyId);
      replacements.setObject(2, originalTokenId);
      revokedFamilyTokens.setObject(1, familyId);
      assertThat(count(family)).isEqualTo(2);
      assertThat(count(replacements)).isEqualTo(1);
      assertThat(count(revokedFamilyTokens)).isEqualTo(2);
    }
  }

  private int count(PreparedStatement statement) throws SQLException {
    try (var rows = statement.executeQuery()) {
      assertThat(rows.next()).isTrue();
      return rows.getInt(1);
    }
  }

  private MvcResult get(Future<MvcResult> result) {
    try {
      return result.get(5, TimeUnit.SECONDS);
    } catch (Exception exception) {
      throw new AssertionError(exception);
    }
  }

  private User user(String email) {
    User user = new User();
    user.setEmail(email);
    user.setActive(true);
    return user;
  }

  private JsonNode jwtPayload(String token) throws Exception {
    String payload = token.split("\\.")[1];
    return objectMapper.readTree(Base64.getUrlDecoder().decode(payload));
  }

  private static String sha256(String value) {
    try {
      return java.util.HexFormat.of()
          .formatHex(
              MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException exception) {
      throw new AssertionError(exception);
    }
  }
}
