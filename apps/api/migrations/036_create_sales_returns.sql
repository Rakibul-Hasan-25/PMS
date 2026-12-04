-- =========================================================
-- 036: Sales returns
-- =========================================================

CREATE TABLE sales_returns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    return_number VARCHAR(60) NOT NULL UNIQUE,

    sale_id UUID NOT NULL
        REFERENCES sales(id) ON DELETE RESTRICT,

    customer_id UUID
        REFERENCES customers(id) ON DELETE RESTRICT,

    return_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (
            status IN ('DRAFT', 'POSTED', 'CANCELLED')
        ),

    settlement_method TEXT NOT NULL DEFAULT 'CUSTOMER_CREDIT'
        CHECK (
            settlement_method IN (
                'CUSTOMER_CREDIT',
                'CASH_REFUND',
                'NO_REFUND'
            )
        ),

    total_amount NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (total_amount >= 0),

    reason TEXT,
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

    CONSTRAINT sales_returns_customer_credit_check
        CHECK (
            settlement_method <> 'CUSTOMER_CREDIT'
            OR customer_id IS NOT NULL
        ),

    CONSTRAINT sales_returns_posted_check
        CHECK (
            status <> 'POSTED'
            OR (
                posted_by IS NOT NULL
                AND posted_at IS NOT NULL
            )
        ),

    CONSTRAINT sales_returns_cancelled_check
        CHECK (
            status <> 'CANCELLED'
            OR (
                cancelled_by IS NOT NULL
                AND cancelled_at IS NOT NULL
                AND NULLIF(BTRIM(cancellation_reason), '') IS NOT NULL
            )
        ),

    CONSTRAINT sales_returns_id_sale_unique
        UNIQUE (id, sale_id),

    CONSTRAINT sales_returns_id_customer_unique
        UNIQUE (id, customer_id)
);

CREATE INDEX sales_returns_sale_idx
ON sales_returns (sale_id, return_date DESC);

CREATE INDEX sales_returns_customer_idx
ON sales_returns (customer_id, return_date DESC)
WHERE customer_id IS NOT NULL;

CREATE INDEX sales_returns_status_idx
ON sales_returns (status, return_date DESC);


-- A return must refer to a posted sale and the same customer.
CREATE OR REPLACE FUNCTION validate_sales_return_header()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    original_status TEXT;
    original_customer_id UUID;
BEGIN
    SELECT status, customer_id
    INTO original_status, original_customer_id
    FROM sales
    WHERE id = NEW.sale_id;

    IF original_status IS DISTINCT FROM 'POSTED' THEN
        RAISE EXCEPTION
            'A return can only be created for a posted sale';
    END IF;

    IF NEW.customer_id IS DISTINCT FROM original_customer_id THEN
        RAISE EXCEPTION
            'The return customer must match the original sale customer';
    END IF;

    IF NEW.settlement_method = 'CUSTOMER_CREDIT'
       AND NEW.customer_id IS NULL THEN
        RAISE EXCEPTION
            'Customer credit requires a registered customer';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_returns_validate_trigger
BEFORE INSERT OR UPDATE OF sale_id, customer_id, settlement_method
ON sales_returns
FOR EACH ROW
EXECUTE FUNCTION validate_sales_return_header();


-- Only allow DRAFT -> POSTED or DRAFT -> CANCELLED.
CREATE OR REPLACE FUNCTION validate_sales_return_status()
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
        'Invalid sales return status transition: % -> %',
        OLD.status,
        NEW.status;
END;
$$;

CREATE TRIGGER sales_returns_status_trigger
BEFORE UPDATE OF status
ON sales_returns
FOR EACH ROW
EXECUTE FUNCTION validate_sales_return_status();


-- Posted and cancelled returns cannot be edited or deleted.
CREATE OR REPLACE FUNCTION protect_sales_return()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status <> 'DRAFT' THEN
            RAISE EXCEPTION
                'Posted or cancelled sales returns cannot be deleted';
        END IF;

        RETURN OLD;
    END IF;

    IF OLD.status <> 'DRAFT'
       AND NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION
            'Posted or cancelled sales returns are immutable';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_returns_immutable_trigger
BEFORE UPDATE OR DELETE
ON sales_returns
FOR EACH ROW
EXECUTE FUNCTION protect_sales_return();


CREATE OR REPLACE FUNCTION set_sales_returns_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_returns_updated_at_trigger
BEFORE UPDATE
ON sales_returns
FOR EACH ROW
EXECUTE FUNCTION set_sales_returns_updated_at();