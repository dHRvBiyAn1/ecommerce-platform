package com.project.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.order.config.ActivityConfig;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.jdbc.test.autoconfigure.AutoConfigureTestDatabase;
import org.springframework.boot.jdbc.test.autoconfigure.JdbcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** The log that all services with PostgreSQL share. */
@Testcontainers
@JdbcTest(properties = "spring.cloud.config.enabled=false")
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(ActivityConfig.class)
@Transactional(propagation = Propagation.NOT_SUPPORTED)
class ActivityLogPostgresTest {

  @Container
  static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
    registry.add("spring.datasource.username", POSTGRES::getUsername);
    registry.add("spring.datasource.password", POSTGRES::getPassword);
  }

  @Autowired private JdbcTemplate jdbc;
  @Autowired private ActivityLog log;

  @BeforeEach
  void setUp() {
    jdbc.execute("DROP TABLE IF EXISTS things");
    jdbc.execute("CREATE TABLE things (name TEXT)");
    jdbc.update("DELETE FROM order_activity");
  }

  @Test
  void theChangeAndItsEntryAreSavedTogetherOrNotAtAll() {
    assertThat(log.record(entry("Good"), () -> jdbc.update("INSERT INTO things VALUES ('a')")))
        .isEqualTo(1);
    assertThatThrownBy(
            () ->
                log.record(
                    entry("Change fails"),
                    () -> {
                      jdbc.update("INSERT INTO things VALUES ('b')");
                      throw new IllegalStateException("no");
                    }))
        .hasMessage("no");
    Activity broken = new Activity(null, Instant.now(), null, null, "Entry fails", "x", null);
    assertThatThrownBy(
            () -> log.record(broken, () -> jdbc.update("INSERT INTO things VALUES ('c')")))
        .isInstanceOf(DataIntegrityViolationException.class);

    assertThat(jdbc.queryForList("SELECT name FROM things", String.class)).containsExactly("a");
    assertThat(log.before(null)).extracting(Activity::action).containsExactly("Good");
  }

  @Test
  void olderEntriesFollowWithoutAGapOrARepeat() {
    IntStream.range(0, 120).forEach(i -> log.add(entry("Action " + i)));

    List<String> read = new ArrayList<>();
    String last = null;
    for (int size : new int[] {50, 50, 20, 0}) {
      List<Activity> page = log.before(last);
      assertThat(page).hasSize(size);
      page.forEach(entry -> read.add(entry.action()));
      if (size > 0) last = page.getLast().id();
    }
    assertThat(read)
        .containsExactlyElementsOf(
            IntStream.range(0, 120).mapToObj(i -> "Action " + (119 - i)).toList());
  }

  private static Activity entry(String action) {
    return Activity.now(action, "Subject", null);
  }
}
