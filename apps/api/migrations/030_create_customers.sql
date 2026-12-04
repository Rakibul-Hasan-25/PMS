
-- =========================================================
-- 030: Customers
-- Optional customer records shared by pharmacy and store POS.
-- =========================================================

CREATE TABLE customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    customer_number VARCHAR(50) UNIQUE,

    full_name VARCHAR(200) NOT NULL,

    phone VARCHAR(30),
    email VARCHAR(255),

    address TEXT,

    date_of_birth DATE,

    notes TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT customers_name_check
        CHECK (LENGTH(BTRIM(full_name)) > 0),

    CONSTRAINT customers_phone_check
        CHECK (
            phone IS NULL
            OR LENGTH(BTRIM(phone)) > 0
        ),

    CONSTRAINT customers_email_check
        CHECK (
            email IS NULL
            OR LENGTH(BTRIM(email)) > 0
        )
);

-- Multiple customers may share a phone number in some cases,
-- so phone is indexed but not globally unique.
CREATE INDEX customers_phone_idx
ON customers (phone)
WHERE phone IS NOT NULL;

CREATE INDEX customers_name_idx
ON customers (LOWER(full_name));

CREATE INDEX customers_active_idx
ON customers (is_active);

CREATE INDEX customers_created_at_idx
ON customers (created_at DESC);


CREATE OR REPLACE FUNCTION set_customers_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER customers_updated_at_trigger
BEFORE UPDATE ON customers
FOR EACH ROW
EXECUTE FUNCTION set_customers_updated_at();
