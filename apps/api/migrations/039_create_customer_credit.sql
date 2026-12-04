-- =========================================================
-- 039: Customer credit ledger and redemption
-- =========================================================


-- =========================================================
-- 1. CUSTOMER CREDIT LEDGER
-- Positive amount_delta increases credit.
-- Negative amount_delta decreases credit.
-- =========================================================

CREATE TABLE customer_credit_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    customer_id UUID NOT NULL
        REFERENCES customers(id) ON DELETE RESTRICT,

    entry_type TEXT NOT NULL
        CHECK (
            entry_type IN (
                'SALE_RETURN',
                'MANUAL_CREDIT',
                'MANUAL_DEBIT'
            )
        ),

    amount_delta NUMERIC(20, 4) NOT NULL
        CHECK (amount_delta <> 0),

    sales_return_id UUID,

    notes TEXT,

    created_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT customer_credit_entries_type_check
        CHECK (
            (
                entry_type = 'SALE_RETURN'
                AND amount_delta > 0
                AND sales_return_id IS NOT NULL
            )
            OR
            (
                entry_type = 'MANUAL_CREDIT'
                AND amount_delta > 0
                AND sales_return_id IS NULL
            )
            OR
            (
                entry_type = 'MANUAL_DEBIT'
                AND amount_delta < 0
                AND sales_return_id IS NULL
            )
        ),

    CONSTRAINT customer_credit_entries_return_fk
        FOREIGN KEY (sales_return_id, customer_id)
        REFERENCES sales_returns (id, customer_id)
        ON DELETE RESTRICT,

    CONSTRAINT customer_credit_entries_id_customer_unique
        UNIQUE (id, customer_id)
);

CREATE UNIQUE INDEX customer_credit_entries_return_unique
ON customer_credit_entries (sales_return_id)
WHERE sales_return_id IS NOT NULL;

CREATE INDEX customer_credit_entries_customer_idx
ON customer_credit_entries (customer_id, created_at DESC);


-- Validate credit generated from a sales return.
CREATE OR REPLACE FUNCTION validate_customer_credit_entry()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    return_status TEXT;
    return_method TEXT;
    return_customer_id UUID;
    return_total NUMERIC(20, 4);
BEGIN
    IF NEW.entry_type = 'SALE_RETURN' THEN
        SELECT
            status,
            settlement_method,
            customer_id,
            total_amount
        INTO
            return_status,
            return_method,
            return_customer_id,
            return_total
        FROM sales_returns
        WHERE id = NEW.sales_return_id;

        IF return_status IS DISTINCT FROM 'POSTED' THEN
            RAISE EXCEPTION
                'Customer credit can only be created for a posted sales return';
        END IF;

        IF return_method IS DISTINCT FROM 'CUSTOMER_CREDIT' THEN
            RAISE EXCEPTION
                'This sales return is not settled through customer credit';
        END IF;

        IF NEW.customer_id IS DISTINCT FROM return_customer_id THEN
            RAISE EXCEPTION
                'Credit customer does not match the sales return customer';
        END IF;

        IF NEW.amount_delta IS DISTINCT FROM return_total THEN
            RAISE EXCEPTION
                'Customer credit amount must equal the sales return total';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER customer_credit_entries_validate_trigger
BEFORE INSERT OR UPDATE
ON customer_credit_entries
FOR EACH ROW
EXECUTE FUNCTION validate_customer_credit_entry();


-- Ledger entries are immutable. Corrections use new entries.
CREATE OR REPLACE FUNCTION prevent_customer_credit_entry_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'Customer credit entries are immutable; create a correcting entry instead';
END;
$$;

CREATE TRIGGER customer_credit_entries_immutable_trigger
BEFORE UPDATE OR DELETE
ON customer_credit_entries
FOR EACH ROW
EXECUTE FUNCTION prevent_customer_credit_entry_mutation();


-- =========================================================
-- 2. CUSTOMER CREDIT APPLICATIONS
-- An application redeems credit against a draft sale.
-- =========================================================

CREATE TABLE customer_credit_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    credit_entry_id UUID NOT NULL,

    customer_id UUID NOT NULL,

    sale_id UUID NOT NULL,

    amount NUMERIC(20, 4) NOT NULL
        CHECK (amount > 0),

    created_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT customer_credit_applications_credit_fk
        FOREIGN KEY (credit_entry_id, customer_id)
        REFERENCES customer_credit_entries (id, customer_id)
        ON DELETE RESTRICT,

    CONSTRAINT customer_credit_applications_sale_fk
        FOREIGN KEY (sale_id, customer_id)
        REFERENCES sales (id, customer_id)
        ON DELETE RESTRICT,

    CONSTRAINT customer_credit_applications_id_sale_unique
        UNIQUE (id, sale_id)
);

CREATE INDEX customer_credit_applications_entry_idx
ON customer_credit_applications (credit_entry_id);

CREATE INDEX customer_credit_applications_sale_idx
ON customer_credit_applications (sale_id);

CREATE INDEX customer_credit_applications_customer_idx
ON customer_credit_applications (customer_id, created_at DESC);


-- Lock the customer and credit entry to prevent concurrent overspending.
CREATE OR REPLACE FUNCTION validate_customer_credit_application()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    sale_status TEXT;
    sale_customer_id UUID;

    credit_amount NUMERIC(20, 4);
    already_applied NUMERIC(20, 4);
BEGIN
    PERFORM id
    FROM customers
    WHERE id = NEW.customer_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Customer does not exist';
    END IF;

    SELECT status, customer_id
    INTO sale_status, sale_customer_id
    FROM sales
    WHERE id = NEW.sale_id;

    IF sale_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Customer credit can only be applied to a draft sale';
    END IF;

    IF sale_customer_id IS DISTINCT FROM NEW.customer_id THEN
        RAISE EXCEPTION
            'Customer credit must belong to the sale customer';
    END IF;

    SELECT amount_delta
    INTO credit_amount
    FROM customer_credit_entries
    WHERE id = NEW.credit_entry_id
      AND customer_id = NEW.customer_id
    FOR UPDATE;

    IF NOT FOUND OR credit_amount <= 0 THEN
        RAISE EXCEPTION
            'The selected credit entry is unavailable for redemption';
    END IF;

    SELECT COALESCE(SUM(amount), 0)
    INTO already_applied
    FROM customer_credit_applications
    WHERE credit_entry_id = NEW.credit_entry_id
      AND id IS DISTINCT FROM NEW.id;

    IF already_applied + NEW.amount > credit_amount THEN
        RAISE EXCEPTION
            'The requested amount exceeds the remaining balance of this credit entry';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER customer_credit_applications_validate_trigger
BEFORE INSERT OR UPDATE
ON customer_credit_applications
FOR EACH ROW
EXECUTE FUNCTION validate_customer_credit_application();


CREATE OR REPLACE FUNCTION guard_customer_credit_application_delete()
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
            'Credit applications cannot be deleted after the sale leaves draft status';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER customer_credit_applications_delete_guard
BEFORE DELETE
ON customer_credit_applications
FOR EACH ROW
EXECUTE FUNCTION guard_customer_credit_application_delete();


-- =========================================================
-- 3. CONNECT CREDIT APPLICATIONS TO SALE PAYMENTS
-- =========================================================

ALTER TABLE sale_payments
ADD COLUMN customer_credit_application_id UUID;

ALTER TABLE sale_payments
ADD CONSTRAINT sale_payments_credit_application_fk
FOREIGN KEY (customer_credit_application_id, sale_id)
REFERENCES customer_credit_applications (id, sale_id)
ON DELETE RESTRICT;

ALTER TABLE sale_payments
ADD CONSTRAINT sale_payments_credit_application_unique
UNIQUE (customer_credit_application_id);

ALTER TABLE sale_payments
DROP CONSTRAINT sale_payments_payment_method_check;

ALTER TABLE sale_payments
ADD CONSTRAINT sale_payments_payment_method_check
CHECK (
    payment_method IN (
        'CASH',
        'CARD',
        'BANK_TRANSFER',
        'MOBILE_BANKING',
        'CHEQUE',
        'OTHER',
        'CUSTOMER_CREDIT'
    )
);

ALTER TABLE sale_payments
ADD CONSTRAINT sale_payments_credit_method_check
CHECK (
    (
        payment_method = 'CUSTOMER_CREDIT'
        AND customer_credit_application_id IS NOT NULL
    )
    OR
    (
        payment_method <> 'CUSTOMER_CREDIT'
        AND customer_credit_application_id IS NULL
    )
);


-- Extend the existing payment validator.
CREATE OR REPLACE FUNCTION validate_sale_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_status TEXT;
    application_amount NUMERIC(20, 4);
    application_sale_id UUID;
BEGIN
    SELECT status
    INTO current_status
    FROM sales
    WHERE id = NEW.sale_id;

    IF current_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Payments can only be changed while the sale is a draft';
    END IF;

    IF NEW.payment_method = 'CUSTOMER_CREDIT' THEN
        SELECT amount, sale_id
        INTO application_amount, application_sale_id
        FROM customer_credit_applications
        WHERE id = NEW.customer_credit_application_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION
                'The customer credit application does not exist';
        END IF;

        IF application_sale_id IS DISTINCT FROM NEW.sale_id
           OR application_amount IS DISTINCT FROM NEW.amount THEN
            RAISE EXCEPTION
                'The customer credit payment must match its credit application';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;


-- Ensure every credit application has a matching sale payment.
CREATE OR REPLACE FUNCTION ensure_customer_credit_application_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM sale_payments
        WHERE customer_credit_application_id = NEW.id
          AND sale_id = NEW.sale_id
          AND amount = NEW.amount
          AND payment_method = 'CUSTOMER_CREDIT'
    ) THEN
        RAISE EXCEPTION
            'A customer credit application must have a matching sale payment';
    END IF;

    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER customer_credit_application_payment_check
AFTER INSERT OR UPDATE
ON customer_credit_applications
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION ensure_customer_credit_application_payment();


-- A posted return settled as customer credit must have its ledger entry.
CREATE OR REPLACE FUNCTION ensure_sales_return_credit_entry()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = 'POSTED'
       AND NEW.settlement_method = 'CUSTOMER_CREDIT' THEN

        IF NOT EXISTS (
            SELECT 1
            FROM customer_credit_entries
            WHERE sales_return_id = NEW.id
              AND customer_id = NEW.customer_id
              AND entry_type = 'SALE_RETURN'
              AND amount_delta = NEW.total_amount
        ) THEN
            RAISE EXCEPTION
                'A customer-credit return must create its matching customer credit ledger entry';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER sales_return_credit_entry_check
AFTER INSERT OR UPDATE
ON sales_returns
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION ensure_sales_return_credit_entry();


-- =========================================================
-- 4. CUSTOMER CREDIT BALANCE VIEW
-- Balance = ledger entries - credit applications.
-- =========================================================

CREATE OR REPLACE VIEW customer_credit_balances AS
SELECT
    c.id AS customer_id,
    COALESCE(
        (
            SELECT SUM(e.amount_delta)
            FROM customer_credit_entries e
            WHERE e.customer_id = c.id
        ),
        0
    )
    -
    COALESCE(
        (
            SELECT SUM(a.amount)
            FROM customer_credit_applications a
            WHERE a.customer_id = c.id
        ),
        0
    ) AS available_credit
FROM customers c;