-- Notes of the team about a customer. The customer never sees them.
CREATE TABLE user_notes (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    author_name VARCHAR(255) NOT NULL,
    text        VARCHAR(2000) NOT NULL,
    created_at  TIMESTAMP NOT NULL
);

CREATE INDEX idx_user_notes_user ON user_notes (user_id, created_at DESC);
