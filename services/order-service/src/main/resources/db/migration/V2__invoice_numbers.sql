ALTER TABLE orders ADD COLUMN invoice_number VARCHAR(32) UNIQUE;

CREATE TABLE invoice_counters (
    year        INT PRIMARY KEY,
    last_number BIGINT NOT NULL
);

/* A paid order gets the next number of its year (India time) in the same write that marks it paid.
   So no number is used twice or left out. After 999999 the number just gets longer. */
CREATE FUNCTION assign_invoice_number() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    invoice_year INT := EXTRACT(YEAR FROM NEW.paid_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata');
    next_number  BIGINT;
BEGIN
    INSERT INTO invoice_counters AS c (year, last_number) VALUES (invoice_year, 1)
    ON CONFLICT (year) DO UPDATE SET last_number = c.last_number + 1
    RETURNING c.last_number INTO next_number;
    NEW.invoice_number := 'INV-' || invoice_year || '-'
        || lpad(next_number::text, greatest(6, length(next_number::text)), '0');
    RETURN NEW;
END
$$;

CREATE TRIGGER orders_invoice_number BEFORE INSERT OR UPDATE OF paid_at ON orders
    FOR EACH ROW WHEN (NEW.paid_at IS NOT NULL AND NEW.invoice_number IS NULL)
    EXECUTE FUNCTION assign_invoice_number();

/* Orders that were paid before get their numbers in the order of payment. */
DO $$
DECLARE
    paid RECORD;
BEGIN
    FOR paid IN SELECT id FROM orders WHERE paid_at IS NOT NULL ORDER BY paid_at, id LOOP
        UPDATE orders SET paid_at = paid_at WHERE id = paid.id;
    END LOOP;
END
$$;
