
-- =========================================================
-- 034: Sale payments
-- Supports split payments for a single invoice.
-- =========================================================

CREATE TABLE sale_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    sale_id UUID NOT NULL
        REFERENCES sales(id) ON DELETE RESTRICT,

    payment_method TEXT NOT NULL
        CHECK (
            payment_method IN (
                'CASH',
                'CARD',
                'BANK_TRANSFER',
                'MOBILE_BANKING',
                'CHEQUE',
                'OTHER'
            )
        ),

    amount NUMERIC(20, 4) NOT NULL
        CHECK (amount > 0),

    payment_reference VARCHAR(150),

    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    received_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX sale_payments_sale_idx
ON sale_payments (sale_id);

CREATE INDEX sale_payments_received_at_idx
ON sale_payments (received_at DESC);

CREATE INDEX sale_payments_method_idx
ON sale_payments (payment_method, received_at DESC);

CREATE INDEX sale_payments_reference_idx
ON sale_payments (payment_reference)
WHERE payment_reference IS NOT NULL;


-- Payments can only be added or changed while the sale is a draft.
CREATE OR REPLACE FUNCTION validate_sale_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    sale_status TEXT;
BEGIN
    SELECT status
    INTO sale_status
    FROM sales
    WHERE id = NEW.sale_id;

    IF sale_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Payments can only be changed while the sale is a draft';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sale_payments_validate_trigger
BEFORE INSERT OR UPDATE
ON sale_payments
FOR EACH ROW
EXECUTE FUNCTION validate_sale_payment();


CREATE OR REPLACE FUNCTION guard_sale_payment_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    sale_status TEXT;
BEGIN
    SELECT status
    INTO sale_status
    FROM sales
    WHERE id = OLD.sale_id;

    IF sale_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Payments cannot be deleted after the sale leaves draft status';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER sale_payments_delete_guard
BEFORE DELETE
ON sale_payments
FOR EACH ROW
EXECUTE FUNCTION guard_sale_payment_delete();
