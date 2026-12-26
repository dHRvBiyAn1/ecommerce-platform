package com.project.order.service;

import com.project.common.exception.BusinessException;
import com.project.order.exception.OrderValidationException;
import com.project.order.generated.model.PayoutOverview;
import com.project.order.generated.model.PayoutRequest;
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

  /** The columns of the order database hold UTC times without a zone. */
  private static final String UNTIL = "(CAST(? AS timestamptz) AT TIME ZONE 'UTC')";

  private static final String BALANCES =
      """
      WITH unpaid AS (
          SELECT seller_id,
                 COALESCE(sum(earned) FILTER (WHERE payable_from <= %1$s), 0) AS payable,
                 COALESCE(sum(earned) FILTER (WHERE payable_from IS NULL OR payable_from > %1$s), 0)
                     AS waiting
          FROM seller_open_items GROUP BY seller_id
      ), sent AS (
          SELECT seller_id, sum(amount) AS paid FROM seller_payouts GROUP BY seller_id
      )
      SELECT seller_id, COALESCE(waiting, 0) AS waiting, COALESCE(payable, 0) AS payable,
             COALESCE(paid, 0) AS paid
      FROM unpaid FULL JOIN sent USING (seller_id)
      """
          .formatted(UNTIL);

  private final JdbcTemplate jdbc;

  /** Every seller with money, the highest payable amount first. */
  // shortcut: all sellers and the latest 200 payouts, page when there are more
  public PayoutOverview overview() {
    OffsetDateTime until = now();
    return new PayoutOverview()
        .until(until)
        .sellers(
            jdbc.query(
                BALANCES + "ORDER BY payable DESC, seller_id",
                SellerPayoutService::balance,
                until,
                until))
        .payouts(
            jdbc.query(
                "SELECT * FROM seller_payouts ORDER BY paid_at DESC, id LIMIT 200",
                SellerPayoutService::payout));
  }

  public SellerEarnings earnings(UUID sellerId) {
    OffsetDateTime until = now();
    SellerBalance balance =
        jdbc
            .query(
                BALANCES + "WHERE seller_id = ?",
                SellerPayoutService::balance,
                until,
                until,
                sellerId)
            .stream()
            .findFirst()
            .orElseGet(
                () ->
                    new SellerBalance(sellerId, BigDecimal.ZERO, BigDecimal.ZERO, BigDecimal.ZERO));
    List<SellerPayout> payouts =
        jdbc.query(
            "SELECT * FROM seller_payouts WHERE seller_id = ? ORDER BY paid_at DESC, id LIMIT 200",
            SellerPayoutService::payout,
            sellerId);
    return new SellerEarnings(
        balance.getWaiting(), balance.getPayable(), balance.getPaid(), payouts);
  }

  /**
   * Records money that an administrator already sent. The amount must be what is payable at the
   * time the administrator looked, so what became payable since then waits for the next payout.
   */
  @Transactional
  public SellerPayout pay(PayoutRequest request, UUID adminId) {
    UUID sellerId = request.getSellerId();
    OffsetDateTime until = request.getUntil();
    if (until.isAfter(now())) {
      throw new OrderValidationException("The time of a payout cannot be in the future");
    }
    // A second payout for this seller waits here, and then finds nothing left to pay.
    jdbc.query(
        "SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", row -> {}, sellerId.toString());
    // One statement, so that the amount and the items are from the same moment.
    return jdbc
        .query(
            """
            WITH due AS (
                SELECT * FROM seller_open_items WHERE seller_id = ? AND payable_from <= %s
            ), payout AS (
                INSERT INTO seller_payouts
                    (id, seller_id, amount, commission, items, reference, paid_by, paid_at)
                SELECT gen_random_uuid(), seller_id, sum(earned), sum(commission), count(*), ?, ?,
                       now() AT TIME ZONE 'UTC'
                FROM due GROUP BY seller_id HAVING sum(earned) = ? AND sum(earned) > 0
                RETURNING *
            ), paid_items AS (
                INSERT INTO seller_payout_items (line_id, payout_id)
                SELECT due.line_id, payout.id FROM due, payout
            )
            SELECT * FROM payout
            """
                .formatted(UNTIL),
            SellerPayoutService::payout,
            sellerId,
            until,
            request.getReference().trim(),
            adminId,
            request.getAmount())
        .stream()
        .findFirst()
        .orElseThrow(
            () ->
                new BusinessException(
                    HttpStatus.CONFLICT,
                    "PAYOUT_CHANGED",
                    "The amount has changed. Nothing was saved. Load the page again and check it"
                        + " before you pay."));
  }

  /** Whole seconds, so that the time survives the way through the browser. */
  private OffsetDateTime now() {
    return jdbc.queryForObject("SELECT date_trunc('second', now())", OffsetDateTime.class);
  }

  private static SellerBalance balance(ResultSet row, int index) throws SQLException {
    return new SellerBalance(
        row.getObject("seller_id", UUID.class),
        row.getBigDecimal("waiting"),
        row.getBigDecimal("payable"),
        row.getBigDecimal("paid"));
  }

  private static SellerPayout payout(ResultSet row, int index) throws SQLException {
    return new SellerPayout(
        row.getObject("id", UUID.class),
        row.getObject("seller_id", UUID.class),
        row.getBigDecimal("amount"),
        row.getBigDecimal("commission"),
        row.getInt("items"),
        row.getString("reference"),
        row.getObject("paid_at", LocalDateTime.class).atOffset(ZoneOffset.UTC));
  }
}
