/* The shop's share, fixed when the item is ordered. Items without a seller have none. */
ALTER TABLE order_items ADD COLUMN commission_rate NUMERIC(5, 4);
UPDATE order_items SET commission_rate = 0.10 WHERE seller_id IS NOT NULL;
ALTER TABLE order_items ADD CONSTRAINT order_items_commission
    CHECK (seller_id IS NULL OR (commission_rate IS NOT NULL AND commission_rate BETWEEN 0 AND 1));

/* Money for a seller. Open until the bank reference is saved: then paid_at is set too. */
CREATE TABLE seller_payouts (
    id         UUID PRIMARY KEY,
    seller_id  UUID NOT NULL,
    amount     NUMERIC(19, 2) NOT NULL CHECK (amount > 0),
    commission NUMERIC(19, 2) NOT NULL,
    items      INT NOT NULL,
    started_by UUID NOT NULL,
    started_at TIMESTAMP NOT NULL,
    reference  VARCHAR(64),
    paid_at    TIMESTAMP,
    CHECK ((reference IS NULL) = (paid_at IS NULL))
);
CREATE UNIQUE INDEX idx_seller_payouts_open ON seller_payouts (seller_id) WHERE paid_at IS NULL;
CREATE INDEX idx_seller_payouts_seller ON seller_payouts (seller_id, paid_at DESC);

/* The primary key makes sure that no item is paid twice. Cancelling an open payout frees its items. */
CREATE TABLE seller_payout_items (
    line_id   VARCHAR(64) PRIMARY KEY,
    payout_id UUID NOT NULL REFERENCES seller_payouts (id) ON DELETE CASCADE
);

/* What was sold and is in no payout yet. payable_from is empty while nobody can know it. */
CREATE VIEW seller_open_items AS
SELECT i.line_id,
       i.seller_id,
       i.total_price - round(i.total_price * i.commission_rate, 2) AS earned,
       round(i.total_price * i.commission_rate, 2) AS commission,
       /* 7 days to return an item, and one more so that a last-minute return is never missed. */
       CASE WHEN o.status = 'DELIVERED' AND i.return_status IS DISTINCT FROM 'REQUESTED'
            THEN o.delivered_at + INTERVAL '8 days' END AS payable_from
FROM order_items i
JOIN orders o ON o.id = i.order_id
WHERE i.seller_id IS NOT NULL
  AND o.paid_at IS NOT NULL
  AND o.status NOT IN ('CANCELLED', 'REFUNDED')
  AND o.payment_status <> 'REFUNDED'
  AND i.return_status IS DISTINCT FROM 'APPROVED'
  AND NOT EXISTS (SELECT 1 FROM seller_payout_items p WHERE p.line_id = i.line_id);
