/* Who changed what, and when. Saved together with the change. The shop never edits or deletes a row. */
CREATE TABLE payment_activity (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    happened_at TIMESTAMPTZ NOT NULL,
    actor_id    UUID, /* empty when the shop did it by itself */
    actor       TEXT NOT NULL,
    action      TEXT NOT NULL,
    subject     TEXT NOT NULL,
    details     TEXT
);
