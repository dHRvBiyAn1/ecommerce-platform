CREATE TABLE payments (
    id                         VARCHAR(64) PRIMARY KEY,
    version                    BIGINT NOT NULL,
    payment_reference          VARCHAR(64) NOT NULL UNIQUE,
    /* One payment per order. */
    order_id                   VARCHAR(64) NOT NULL UNIQUE,
    order_number               VARCHAR(64),
    user_id                    UUID NOT NULL,
    user_email                 TEXT,
    status                     VARCHAR(32) NOT NULL,
    payment_method             TEXT,
    amount                     NUMERIC(19, 2) NOT NULL CHECK (amount >= 0),
    refunded_amount            NUMERIC(19, 2) NOT NULL,
    currency                   VARCHAR(3) NOT NULL,
    transaction_id             TEXT,
    gateway_response           TEXT,
    failure_reason             TEXT,
    retry_count                INT NOT NULL,
    description                TEXT,
    created_at                 TIMESTAMP NOT NULL,
    updated_at                 TIMESTAMP NOT NULL,
    completed_at               TIMESTAMP,
    create_operation_id        VARCHAR(64),
    active_refund_operation_id VARCHAR(64),
    last_refund_operation_id   VARCHAR(64),
    state_transitions          JSONB NOT NULL,
    last_webhook_provider      TEXT,
    last_webhook_event_id      TEXT,
    CHECK (refunded_amount BETWEEN 0 AND amount)
);

CREATE INDEX idx_payments_user ON payments (user_id);

/* One row per create, process, cancel or refund request, so a repeated request is not done twice. */
CREATE TABLE payment_operations (
    id                  VARCHAR(64) PRIMARY KEY,
    version             BIGINT NOT NULL,
    operation           VARCHAR(32) NOT NULL,
    user_id             UUID NOT NULL,
    idempotency_key     TEXT NOT NULL,
    payment_id          VARCHAR(64) REFERENCES payments (id),
    order_id            VARCHAR(64),
    status              VARCHAR(32) NOT NULL,
    amount              NUMERIC(19, 2),
    reason              TEXT,
    created_at          TIMESTAMP NOT NULL,
    completed_at        TIMESTAMP,
    event_type          VARCHAR(64),
    outbox_id           VARCHAR(64),
    payload             TEXT,
    transition_sequence BIGINT,
    UNIQUE (operation, user_id, idempotency_key)
);

CREATE TABLE payment_webhook_receipts (
    id                  VARCHAR(64) PRIMARY KEY,
    version             BIGINT NOT NULL,
    provider            VARCHAR(32) NOT NULL,
    event_id            TEXT NOT NULL,
    event_type          TEXT NOT NULL,
    payment_reference   VARCHAR(64) NOT NULL REFERENCES payments (payment_reference),
    received_at         TIMESTAMP NOT NULL,
    status              VARCHAR(32) NOT NULL,
    webhook_status      TEXT,
    transaction_id      TEXT,
    failure_reason      TEXT,
    outbox_id           VARCHAR(64),
    payload             TEXT,
    transition_sequence BIGINT,
    UNIQUE (provider, event_id)
);

/* Events waiting to be sent to Kafka. */
CREATE TABLE payment_outbox (
    id                  VARCHAR(64) PRIMARY KEY,
    version             BIGINT NOT NULL,
    payment_id          VARCHAR(64) NOT NULL REFERENCES payments (id),
    event_type          VARCHAR(64) NOT NULL,
    payload             TEXT NOT NULL,
    transition_sequence BIGINT,
    attempts            INT NOT NULL,
    next_attempt_at     TIMESTAMP,
    lease_until         TIMESTAMP,
    lease_token         VARCHAR(64),
    published_at        TIMESTAMP,
    created_at          TIMESTAMP NOT NULL
);

CREATE INDEX idx_payment_outbox_unpublished ON payment_outbox (payment_id, created_at)
    WHERE published_at IS NULL;
