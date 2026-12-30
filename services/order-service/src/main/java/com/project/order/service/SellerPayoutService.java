package com.project.order.service;

import com.project.common.activity.Activity;
import com.project.common.activity.ActivityLog;
import com.project.common.exception.BusinessException;
import com.project.order.generated.model.PayoutOverview;
import com.project.order.generated.model.SellerBalance;
import com.project.order.generated.model.SellerEarnings;
import com.project.order.generated.model.SellerPayout;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the shop owes its sellers. The view seller_open_items says what each item earns and when.
 */
@Service
@RequiredArgsConstructor
public class SellerPayoutService {

  /** An open payout still counts as payable: the seller does not have the money yet. */
  private static final String BALANCES =
      """
      WITH items AS (
          SELECT seller_id,
                 COALESCE(sum(earned) FILTER (WHERE payable_from <= now() AT TIME ZONE 'UTC'), 0)
                     AS due,
                 sum(earned) AS total
          FROM seller_open_items GROUP BY seller_id
      ), sent AS (
          SELECT seller_id,
                 COALESCE(sum(amount) FILTER (WHERE paid_at IS NULL), 0) AS open,
                 COALESCE(sum(amount) FILTER (WHERE paid_at IS NOT NULL), 0) AS paid
          FROM seller_payouts GROUP BY seller_id
      )
      SELECT seller_id, COALESCE(total - due, 0) AS waiting,
             COALESCE(due, 0) + COALESCE(open, 0) AS payable, COALESCE(paid, 0) AS paid
      FROM items FULL JOIN sent USING (seller_id)
      """;

  private final JdbcTemplate jdbc;
  private final ActivityLog activity;

  /** Every seller with money, the highest payable amount first. */
  // shortcut: all sellers and the latest 200 payouts, page when there are more
  public PayoutOverview overview() {
    return new PayoutOverview()
        .sellers(
            jdbc.query(BALANCES + "ORDER BY payable DESC, seller_id", SellerPayoutService::balance))
        .open(
            jdbc.query(
                "SELECT * FROM seller_payouts WHERE paid_at IS NULL ORDER BY started_at",
                SellerPayoutService::payout))
        .payouts(
            jdbc.query(
                "SELECT * FROM seller_payouts WHERE paid_at IS NOT NULL"
                    + " ORDER BY paid_at DESC, id LIMIT 200",
                SellerPayoutService::payout));
  }

  public SellerEarnings earnings(UUID sellerId) {
    SellerBalance balance =
        jdbc
            .query(BALANCES + "WHERE seller_id = ?", SellerPayoutService::balance, sellerId)
            .stream()
            .findFirst()
            .orElseGet(
                () ->
                    new SellerBalance(sellerId, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO));
    List<SellerPayout> payouts =
        jdbc.query(
            "SELECT * FROM seller_payouts WHERE seller_id = ? AND paid_at IS NOT NULL"
                + " ORDER BY paid_at DESC, id LIMIT 200",
            SellerPayoutService::payout,
            sellerId);
    return new SellerEarnings(
        balance.getWaiting(), balance.getPayable(), balance.getPaid(), payouts);
  }

  /**
   * Reserves everything that is payable now. The administrator sends exactly this amount
   * afterwards, so nothing that happens meanwhile can change it.
   */
  @Transactional
  public SellerPayout start(UUID sellerId, UUID adminId) {
    // A second start for this seller waits here, and then finds the open payout.
    jdbc.query(
        "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", row -> {}, sellerId.toString());
    SellerPayout started =
        jdbc
            .query(
                """
            WITH due AS (
                SELECT * FROM seller_open_items
                WHERE seller_id = ? AND payable_from <= now() AT TIME ZONE 'UTC'
                  AND NOT EXISTS (SELECT 1 FROM seller_payouts p
                                  WHERE p.seller_id = seller_open_items.seller_id
                                    AND p.paid_at IS NULL)
            ), payout AS (
                INSERT INTO seller_payouts
                    (id, seller_id, amount, commission, items, started_by, started_at)
                SELECT gen_random_uuid(), seller_id, sum(earned), sum(commission), count(*), ?,
                       now() AT TIME ZONE 'UTC'
                FROM due GROUP BY seller_id HAVING sum(earned) > 0
                RETURNING *
            ), reserved AS (
                INSERT INTO seller_payout_items (line_id, payout_id)
                SELECT due.line_id, payout.id FROM due, payout
            )
            SELECT * FROM payout
            """,
                SellerPayoutService::payout,
                sellerId,
                adminId)
            .stream()
            .findFirst()
            .orElseThrow(
                () ->
                    changed("Nothing is payable now, or a payout to this seller is already open."));
    log("Payout started", started, "");
    return started;
  }

  /** The money was sent. Saving the same reference again gives the same answer. */
  @Transactional
  public SellerPayout finish(UUID id, String reference) {
    boolean saved =
        jdbc.update(
                "UPDATE seller_payouts SET reference = ?, paid_at = now() AT TIME ZONE 'UTC'"
                    + " WHERE id = ? AND paid_at IS NULL",
                reference.trim(),
                id)
            == 1;
    SellerPayout paid =
        jdbc
            .query(
                "SELECT * FROM seller_payouts WHERE id = ? AND reference = ?",
                SellerPayoutService::payout,
                id,
                reference.trim())
            .stream()
            .findFirst()
            .orElseThrow(SellerPayoutService::closed);
    if (saved) log("Payout paid", paid, ", reference " + paid.getReference());
    return paid;
  }

  /** The money was not sent. Its items are payable again. */
  @Transactional
  public void cancel(UUID id) {
    SellerPayout cancelled =
        jdbc
            .query(
                "DELETE FROM seller_payouts WHERE id = ? AND paid_at IS NULL RETURNING *",
                SellerPayoutService::payout,
                id)
            .stream()
            .findFirst()
            .orElseThrow(SellerPayoutService::closed);
    log("Payout cancelled", cancelled, "");
  }

  private void log(String action, SellerPayout payout, String more) {
    activity.add(
        Activity.now(
            action, payout.getSellerId().toString(), Activity.money(payout.getAmount()) + more));
  }

  private static BusinessException closed() {
    return changed("This payout was already saved or cancelled. Nothing was changed.");
  }

  private static BusinessException changed(String message) {
    return new BusinessException(HttpStatus.CONFLICT, "PAYOUT_CHANGED", message);
  }

  private static SellerBalance balance(ResultSet row, int index) throws SQLException {
    return new SellerBalance(
        row.getObject("seller_id", UUID.class),
        row.getBigDecimal("waiting"),
        row.getBigDecimal("payable"),
        row.getBigDecimal("paid"));
  }

  private static SellerPayout payout(ResultSet row, int index) throws SQLException {
    return new SellerPayout()
        .id(row.getObject("id", UUID.class))
        .sellerId(row.getObject("seller_id", UUID.class))
        .amount(row.getBigDecimal("amount"))
        .commission(row.getBigDecimal("commission"))
        .items(row.getInt("items"))
        .reference(row.getString("reference"))
        .startedAt(utc(row.getObject("started_at", LocalDateTime.class)))
        .paidAt(utc(row.getObject("paid_at", LocalDateTime.class)));
  }

  /** The columns of the order database hold UTC times without a zone. */
  private static OffsetDateTime utc(LocalDateTime time) {
    return time == null ? null : time.atOffset(ZoneOffset.UTC);
  }
}
