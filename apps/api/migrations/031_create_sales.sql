
-- =========================================================
-- 031: Sales
-- =========================================================

CREATE TABLE sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    invoice_number VARCHAR(60) NOT NULL UNIQUE,

    customer_id UUID
        REFERENCES customers(id) ON DELETE RESTRICT,

    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (
            status IN ('DRAFT', 'POSTED', 'CANCELLED')
        ),

    sale_type TEXT NOT NULL DEFAULT 'RETAIL'
        CHECK (
            sale_type IN ('RETAIL', 'WHOLESALE')
        ),

    sale_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    currency_code CHAR(3) NOT NULL DEFAULT 'BDT',

    subtotal NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (subtotal >= 0),

    discount_amount NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (discount_amount >= 0),

    tax_amount NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (tax_amount >= 0),

    rounding_amount NUMERIC(20, 4) NOT NULL DEFAULT 0,

    grand_total NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (grand_total >= 0),

    amount_paid NUMERIC(20, 4) NOT NULL DEFAULT 0,

    change_amount NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (change_amount >= 0),

    notes TEXT,

    created_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    posted_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    posted_at TIMESTAMPTZ,

    cancelled_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    cancelled_at TIMESTAMPTZ,

    cancellation_reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sales_total_check
        CHECK (
            grand_total =
                subtotal
                - discount_amount
                + tax_amount
                + rounding_amount
        ),

    CONSTRAINT sales_discount_check
        CHECK (discount_amount <= subtotal),

    CONSTRAINT sales_amount_paid_check
        CHECK (
            amount_paid >= 0
            AND amount_paid <= grand_total + change_amount
        ),

    CONSTRAINT sales_posted_check
        CHECK (
            status <> 'POSTED'
            OR (
                posted_by IS NOT NULL
                AND posted_at IS NOT NULL
            )
        ),

    CONSTRAINT sales_cancelled_check
        CHECK (
            status <> 'CANCELLED'
            OR (
                cancelled_by IS NOT NULL
                AND cancelled_at IS NOT NULL
                AND NULLIF(BTRIM(cancellation_reason), '') IS NOT NULL
            )
        ),

    CONSTRAINT sales_id_customer_unique
        UNIQUE (id, customer_id)
);

CREATE INDEX sales_customer_idx
ON sales (customer_id, sale_date DESC)
WHERE customer_id IS NOT NULL;

CREATE INDEX sales_status_date_idx
ON sales (status, sale_date DESC);

CREATE INDEX sales_date_idx
ON sales (sale_date DESC);

CREATE INDEX sales_created_by_idx
ON sales (created_by, sale_date DESC);


-- Validate sale status transitions.
CREATE OR REPLACE FUNCTION validate_sale_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'DRAFT'
       AND NEW.status IN ('POSTED', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION
        'Invalid sale status transition: % -> %',
        OLD.status,
        NEW.status;
END;
$$;

CREATE TRIGGER sales_status_trigger
BEFORE UPDATE OF status
ON sales
FOR EACH ROW
EXECUTE FUNCTION validate_sale_status();


-- Protect posted sales.
CREATE OR REPLACE FUNCTION protect_posted_sale()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'POSTED' THEN
            RAISE EXCEPTION
                'Posted sales cannot be deleted';
        END IF;

        RETURN OLD;
    END IF;

    IF OLD.status = 'POSTED'
       AND NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION
            'Posted sales are immutable';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_immutable_trigger
BEFORE UPDATE OR DELETE
ON sales
FOR EACH ROW
EXECUTE FUNCTION protect_posted_sale();


-- Automatically update updated_at.
CREATE OR REPLACE FUNCTION set_sales_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_updated_at_trigger
BEFORE UPDATE ON sales
FOR EACH ROW
EXECUTE FUNCTION set_sales_updated_at();
