
-- =========================================================
-- 017: Inventory batches and serial numbers
-- Supports BATCH, BATCH_EXPIRY and SERIAL tracking policies.
-- =========================================================


-- 1. Inventory batches
CREATE TABLE inventory_batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL
        REFERENCES product_variants(id) ON DELETE RESTRICT,

    batch_number TEXT NOT NULL,

    manufacture_date DATE,
    expiry_date DATE,

    purchase_cost NUMERIC(20, 4),
    mrp NUMERIC(20, 4),

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_batches_dates_check
        CHECK (
            manufacture_date IS NULL
            OR expiry_date IS NULL
            OR manufacture_date <= expiry_date
        ),

    CONSTRAINT inventory_batches_cost_check
        CHECK (purchase_cost IS NULL OR purchase_cost >= 0),

    CONSTRAINT inventory_batches_mrp_check
        CHECK (mrp IS NULL OR mrp >= 0),

    CONSTRAINT inventory_batches_variant_id_unique
        UNIQUE (id, product_variant_id)
);

CREATE UNIQUE INDEX inventory_batches_number_unique
ON inventory_batches (
    product_variant_id,
    UPPER(BTRIM(batch_number))
);

CREATE INDEX inventory_batches_expiry_idx
ON inventory_batches (expiry_date)
WHERE expiry_date IS NOT NULL;

CREATE INDEX inventory_batches_variant_idx
ON inventory_batches (product_variant_id);


-- 2. Validate batch tracking policy.
CREATE OR REPLACE FUNCTION validate_inventory_batch_policy()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
BEGIN
    SELECT tracking_policy
    INTO current_policy
    FROM product_variants
    WHERE id = NEW.product_variant_id;

    IF current_policy NOT IN ('BATCH', 'BATCH_EXPIRY') THEN
        RAISE EXCEPTION
            'Variant % does not support batch tracking',
            NEW.product_variant_id;
    END IF;

    IF current_policy = 'BATCH_EXPIRY'
       AND NEW.expiry_date IS NULL THEN
        RAISE EXCEPTION
            'Expiry date is required for this product variant';
    END IF;

    IF current_policy = 'BATCH'
       AND NEW.expiry_date IS NOT NULL THEN
        RAISE EXCEPTION
            'Expiry date is not enabled for this product variant';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_batches_policy_trigger
BEFORE INSERT OR UPDATE OF product_variant_id, expiry_date
ON inventory_batches
FOR EACH ROW
EXECUTE FUNCTION validate_inventory_batch_policy();


-- 3. Individual serial-number records
CREATE TABLE inventory_serials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL
        REFERENCES product_variants(id) ON DELETE RESTRICT,

    serial_number TEXT NOT NULL,

    current_location_id UUID
        REFERENCES inventory_locations(id) ON DELETE RESTRICT,

    serial_status TEXT NOT NULL DEFAULT 'AVAILABLE'
        CHECK (
            serial_status IN (
                'AVAILABLE',
                'SOLD',
                'RETURNED',
                'DAMAGED',
                'LOST'
            )
        ),

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_serials_id_variant_unique
        UNIQUE (id, product_variant_id)
);

CREATE UNIQUE INDEX inventory_serials_number_unique
ON inventory_serials (
    product_variant_id,
    UPPER(BTRIM(serial_number))
);

CREATE INDEX inventory_serials_location_idx
ON inventory_serials (current_location_id);

CREATE INDEX inventory_serials_status_idx
ON inventory_serials (serial_status);


-- 4. Validate serial tracking policy.
CREATE OR REPLACE FUNCTION validate_inventory_serial_policy()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
BEGIN
    SELECT tracking_policy
    INTO current_policy
    FROM product_variants
    WHERE id = NEW.product_variant_id;

    IF current_policy <> 'SERIAL' THEN
        RAISE EXCEPTION
            'Variant % does not support serial tracking',
            NEW.product_variant_id;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_serials_policy_trigger
BEFORE INSERT OR UPDATE OF product_variant_id
ON inventory_serials
FOR EACH ROW
EXECUTE FUNCTION validate_inventory_serial_policy();
