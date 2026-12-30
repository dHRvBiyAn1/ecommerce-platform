/* Both or none: a number without its courier helps nobody. */
ALTER TABLE orders
    ADD COLUMN courier VARCHAR(60),
    ADD COLUMN tracking_number VARCHAR(40),
    ADD CONSTRAINT orders_tracking CHECK ((courier IS NULL) = (tracking_number IS NULL));
