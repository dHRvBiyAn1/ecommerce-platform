-- One account per mobile number, stored in one form: +91 and ten digits, or another country code.
-- Must stay the same rule as MobileNumber.normalize.
CREATE FUNCTION pg_temp.normal_phone(raw TEXT) RETURNS TEXT AS $$
    SELECT CASE
        WHEN digits ~ '^((\+|00)?91|0)?[6-9][0-9]{9}$' THEN '+91' || right(digits, 10)
        WHEN digits ~ '^\+[1-9][0-9]{7,14}$' AND digits !~ '^\+91' THEN digits
    END
    FROM (SELECT regexp_replace(raw, '[ ()-]', '', 'g') AS digits) AS cleaned
$$ LANGUAGE sql;

-- Numbers that cannot be right become empty. Their owners are asked for one at the next sign-in.
UPDATE users SET phone = pg_temp.normal_phone(phone) WHERE phone IS NOT NULL;

-- When two accounts have the same number, the oldest account keeps it.
UPDATE users u SET phone = NULL
WHERE EXISTS (
    SELECT 1 FROM users older
    WHERE older.phone = u.phone AND (older.created_at, older.id) < (u.created_at, u.id)
);

CREATE UNIQUE INDEX uq_users_phone ON users (phone);
