
-- =========================================================
-- 021: Supplier recovery, stock movement validation,
--      and purchase headers.
--
-- Migration 020 was recorded as applied while its SQL
-- file was empty. Create suppliers here before purchases.
-- =========================================================


-- 1. Correct the nullable unit snapshot validation.
ALTER TABLE stock_movements
DROP CONSTRAINT stock_movements_unit_snapshot_check;

ALTER TABLE stock_movements
ADD CONSTRAINT stock_movements_unit_snapshot_check
CHECK (
    (
        entered_quantity IS NULL
        AND unit_id IS NULL
        AND unit_conversion_factor IS NULL
    )
    OR
    (
        entered_quantity IS NOT NULL
        AND entered_quantity > 0
        AND unit_id IS NOT NULL
        AND unit_conversion_factor IS NOT NULL
        AND unit_conversion_factor > 0
    )
);


-- 2. Create suppliers (recovery of empty migration 020).
CREATE TABLE suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    supplier_code VARCHAR(50),
    name VARCHAR(200) NOT NULL,

    contact_person VARCHAR(150),
    phone VARCHAR(30),
    alternate_phone VARCHAR(30),
    email VARCHAR(255),

    address TEXT,
    city VARCHAR(100),
    notes TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,

    CONSTRAINT suppliers_name_not_empty
        CHECK (LENGTH(BTRIM(name)) > 0),

    CONSTRAINT suppliers_code_not_empty
        CHECK (
            supplier_code IS NULL
            OR LENGTH(BTRIM(supplier_code)) > 0
        )
);

CREATE UNIQUE INDEX suppliers_supplier_code_unique
ON suppliers (LOWER(BTRIM(supplier_code)))
WHERE supplier_code IS NOT NULL
  AND deleted_at IS NULL;

CREATE INDEX suppliers_name_search_idx
ON suppliers (LOWER(name))
WHERE deleted_at IS NULL;

CREATE INDEX suppliers_phone_search_idx
ON suppliers (phone)
WHERE phone IS NOT NULL
  AND deleted_at IS NULL;

CREATE INDEX suppliers_active_idx
ON suppliers (is_active)
WHERE deleted_at IS NULL;


-- 3. Create purchase headers.
CREATE TABLE purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    purchase_number VARCHAR(50) NOT NULL UNIQUE,

    supplier_id UUID NOT NULL
        REFERENCES suppliers(id) ON DELETE RESTRICT,

    supplier_invoice_number VARCHAR(100),

    purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,

    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (
            status IN (
                'DRAFT',
                'RECEIVED',
                'CANCELLED'
            )
        ),

    currency_code CHAR(3) NOT NULL DEFAULT 'BDT',

    subtotal NUMERIC(20, 4) NOT NULL DEFAULT 0,
    discount_amount NUMERIC(20, 4) NOT NULL DEFAULT 0,
    tax_amount NUMERIC(20, 4) NOT NULL DEFAULT 0,
    shipping_amount NUMERIC(20, 4) NOT NULL DEFAULT 0,

    grand_total NUMERIC(20, 4) NOT NULL DEFAULT 0,

    notes TEXT,

    created_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    received_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    received_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT purchases_amounts_check
        CHECK (
            subtotal >= 0
            AND discount_amount >= 0
            AND tax_amount >= 0
            AND shipping_amount >= 0
            AND grand_total >= 0
            AND discount_amount <= subtotal
        ),

    CONSTRAINT purchases_total_check
        CHECK (
            grand_total =
                subtotal
                - discount_amount
                + tax_amount
                + shipping_amount
        ),

    CONSTRAINT purchases_received_at_check
        CHECK (
            status <> 'RECEIVED'
            OR received_at IS NOT NULL
        ),

    CONSTRAINT purchases_id_supplier_unique
        UNIQUE (id, supplier_id)
);

CREATE INDEX purchases_supplier_idx
ON purchases (supplier_id, purchase_date DESC);

CREATE INDEX purchases_status_idx
ON purchases (status, purchase_date DESC);

CREATE INDEX purchases_date_idx
ON purchases (purchase_date DESC);

CREATE UNIQUE INDEX purchases_supplier_invoice_unique
ON purchases (
    supplier_id,
    LOWER(BTRIM(supplier_invoice_number))
)
WHERE supplier_invoice_number IS NOT NULL
  AND BTRIM(supplier_invoice_number) <> '';
