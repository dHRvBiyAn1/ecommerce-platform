package com.project.common.activity;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** The activity log of a service with PostgreSQL. Entries are added and read, never changed. */
public class ActivityLog {

  private final JdbcTemplate jdbc;
  private final TransactionTemplate transaction;
  private final String table;

  /**
   * @param table of this service alone, because some services share a database
   */
  public ActivityLog(JdbcTemplate jdbc, PlatformTransactionManager transactions, String table) {
    this.jdbc = jdbc;
    this.transaction = new TransactionTemplate(transactions);
    this.table = table;
  }

  /** Call it in the transaction of the change. Without one, use {@link #record}. */
  public void add(Activity entry) {
    jdbc.update(
        "INSERT INTO "
            + table
            + " (happened_at, actor_id, actor, action, subject, details)"
            + " VALUES (?, ?, ?, ?, ?, ?)",
        entry.at().atOffset(ZoneOffset.UTC),
        entry.actorId(),
        entry.actor(),
        entry.action(),
        entry.subject(),
        entry.details());
  }

  /** Saves the change and its entry together, or neither. */
  public <T> T record(Activity entry, Supplier<T> change) {
    return transaction.execute(
        status -> {
          T changed = change.get();
          add(entry);
          return changed;
        });
  }

  /**
   * The newest 50 entries, or the 50 before an entry.
   *
   * @param id of that entry, or null
   */
  public List<Activity> before(String id) {
    return jdbc.query(
        "SELECT * FROM " + table + " WHERE id < ? ORDER BY id DESC LIMIT 50",
        (row, index) ->
            new Activity(
                row.getString("id"),
                row.getObject("happened_at", OffsetDateTime.class).toInstant(),
                row.getObject("actor_id", UUID.class),
                row.getString("actor"),
                row.getString("action"),
                row.getString("subject"),
                row.getString("details")),
        id == null ? Long.MAX_VALUE : Long.parseLong(id));
  }
}
