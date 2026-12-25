/* A customer returns whole order lines, each at most once. refund_amount is fixed when it is asked for. */
ALTER TABLE order_items
    ADD COLUMN return_status VARCHAR(16),
    ADD COLUMN return_reason TEXT,
    ADD COLUMN return_answer TEXT,
    ADD COLUMN refund_amount NUMERIC(19, 2);

/* The approved returns together, so that sales reports can leave them out. */
ALTER TABLE orders
    ADD COLUMN refunded_amount NUMERIC(19, 2) NOT NULL DEFAULT 0;
