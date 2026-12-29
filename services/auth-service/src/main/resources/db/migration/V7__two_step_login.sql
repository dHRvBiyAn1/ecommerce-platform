-- user_mfa has been empty since V1. Now it holds the two-step login of a user.
ALTER TABLE user_mfa
    ADD COLUMN last_used_step    BIGINT  NOT NULL DEFAULT 0,
    ADD COLUMN failed_attempts   INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN locked_until      TIMESTAMP,
    ADD COLUMN ticket_hash       VARCHAR(64) UNIQUE,
    ADD COLUMN ticket_expires_at TIMESTAMP;
