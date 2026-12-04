
-- =========================================================
-- 020: Suppliers
-- Plus correction to stock movement unit snapshot validation.
-- =========================================================

-- PostgreSQL CHECK constraints accept NULL results.
-- Explicit IS NOT NULL predicates prevent partial snapshots.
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
