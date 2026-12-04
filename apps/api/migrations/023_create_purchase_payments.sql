
-- =========================================================
-- 023: Purchase payments
-- Multiple payment records can belong to one purchase.
-- =========================================================

CREATE TABLE purchase_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    purchase_id UUID NOT NULL
        REFERENCES purchases(id) ON DELETE RESTRICT,

    payment_method TEXT NOT NULL
        CHECK (
            payment_method IN (
                'CASH',
                'BANK_TRANSFER',
                'CARD',
                'MOBILE_BANKING',
                'CHEQUE',
                'OTHER'
            )
        ),

    amount NUMERIC(20, 4) NOT NULL
        CHECK (amount > 0),

    payment_reference VARCHAR(150),

    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    recorded_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX purchase_payments_purchase_idx
ON purchase_payments (purchase_id, paid_at DESC);

CREATE INDEX purchase_payments_paid_at_idx
ON purchase_payments (paid_at DESC);

CREATE INDEX purchase_payments_method_idx
ON purchase_payments (payment_method, paid_at DESC);


-- Payments cannot be recorded against a cancelled purchase.
CREATE OR REPLACE FUNCTION validate_purchase_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_status TEXT;
BEGIN
    SELECT status
    INTO current_status
    FROM purchases
    WHERE id = NEW.purchase_id;

    IF current_status IS NULL THEN
        RAISE EXCEPTION
            'Purchase % does not exist',
            NEW.purchase_id;
    END IF;

    IF current_status = 'CANCELLED' THEN
        RAISE EXCEPTION
            'Payments cannot be recorded against a cancelled purchase';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER purchase_payments_validate_trigger
BEFORE INSERT OR UPDATE OF purchase_id, amount
ON purchase_payments
FOR EACH ROW
EXECUTE FUNCTION validate_purchase_payment();
