CREATE TABLE orders (
    id                    VARCHAR(64) PRIMARY KEY,
    version               BIGINT NOT NULL,
    order_number          VARCHAR(64) NOT NULL UNIQUE,
    user_id               UUID NOT NULL,
    idempotency_key       TEXT,
    user_email            TEXT,
    status                VARCHAR(32) NOT NULL,
    payment_status        VARCHAR(32) NOT NULL,
    payment_id            TEXT,
    payment_method        TEXT,
    subtotal              NUMERIC(19, 2) NOT NULL,
    tax_amount            NUMERIC(19, 2) NOT NULL,
    shipping_cost         NUMERIC(19, 2) NOT NULL,
    discount_amount       NUMERIC(19, 2) NOT NULL,
    total_amount          NUMERIC(19, 2) NOT NULL CHECK (total_amount >= 0),
    currency              VARCHAR(3) NOT NULL,
    coupon_code           TEXT,
    notes                 TEXT,
    shipping_address      JSONB,
    billing_address       JSONB,
    created_at            TIMESTAMP NOT NULL,
    updated_at            TIMESTAMP NOT NULL,
    paid_at               TIMESTAMP,
    shipped_at            TIMESTAMP,
    delivered_at          TIMESTAMP,
    cancelled_at          TIMESTAMP,
    saga_stage            VARCHAR(32),
    saga_workflow         VARCHAR(32),
    saga_attempts         INT,
    saga_next_attempt_at  TIMESTAMP,
    saga_last_error       TEXT,
    saga_payment_id       TEXT,
    saga_operations       JSONB,
    /* A repeated checkout finds the first order. Orders without a key are not limited. */
    CONSTRAINT uq_orders_user_idempotency_key UNIQUE (user_id, idempotency_key)
);

CREATE INDEX idx_orders_user_created ON orders (user_id, created_at DESC);
CREATE INDEX idx_orders_status_created ON orders (status, created_at DESC);
CREATE INDEX idx_orders_unfinished_saga ON orders (saga_next_attempt_at)
    WHERE saga_stage IN ('RESERVING', 'RETRYABLE');

CREATE TABLE order_items (
    order_id        VARCHAR(64) NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    position        INT NOT NULL,
    line_id         VARCHAR(64) NOT NULL,
    product_id      VARCHAR(64) NOT NULL,
    sku             TEXT,
    product_name    TEXT,
    image_url       TEXT,
    quantity        INT NOT NULL CHECK (quantity > 0),
    unit_price      NUMERIC(19, 2) NOT NULL,
    discount_amount NUMERIC(19, 2) NOT NULL,
    total_price     NUMERIC(19, 2) NOT NULL,
    PRIMARY KEY (order_id, position)
);

/* Events are saved with the order and sent to Kafka afterwards, in position order. */
CREATE TABLE order_outbox (
    order_id        VARCHAR(64) NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    position        INT NOT NULL,
    id              VARCHAR(64) NOT NULL,
    delivery_id     VARCHAR(64) NOT NULL UNIQUE,
    aggregate_type  VARCHAR(32) NOT NULL,
    aggregate_id    VARCHAR(64) NOT NULL,
    event_type      VARCHAR(64) NOT NULL,
    payload         TEXT NOT NULL,
    status          VARCHAR(16) NOT NULL,
    attempts        INT NOT NULL,
    next_attempt_at TIMESTAMP,
    lease_until     TIMESTAMP,
    lease_token     VARCHAR(64),
    published_at    TIMESTAMP,
    created_at      TIMESTAMP NOT NULL,
    processed_at    TIMESTAMP,
    PRIMARY KEY (order_id, position)
);

CREATE INDEX idx_order_outbox_pending ON order_outbox (order_id) WHERE status = 'PENDING';
