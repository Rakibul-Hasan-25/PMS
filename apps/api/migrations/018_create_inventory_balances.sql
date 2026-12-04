
-- =========================================================
-- 018: Inventory balances
-- Current stock by variant, location and optional batch.
-- =========================================================

CREATE TABLE inventory_balances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL
        REFERENCES product_variants(id) ON DELETE RESTRICT,

    location_id UUID NOT NULL
        REFERENCES inventory_locations(id) ON DELETE RESTRICT,

    batch_id UUID,

    on_hand_quantity NUMERIC(20, 8) NOT NULL DEFAULT 0,
    reserved_quantity NUMERIC(20, 8) NOT NULL DEFAULT 0,

    available_quantity NUMERIC(20, 8)
        GENERATED ALWAYS AS (
            on_hand_quantity - reserved_quantity
        ) STORED,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_balances_batch_variant_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (id, product_variant_id)
        ON DELETE RESTRICT,

    CONSTRAINT inventory_balances_quantity_check
        CHECK (
            on_hand_quantity >= 0
            AND reserved_quantity >= 0
            AND reserved_quantity <= on_hand_quantity
        )
);


-- 1. Non-batch-tracked products.
CREATE UNIQUE INDEX inventory_balances_without_batch_unique
ON inventory_balances (product_variant_id, location_id)
WHERE batch_id IS NULL;


-- 2. Batch-tracked products.
CREATE UNIQUE INDEX inventory_balances_with_batch_unique
ON inventory_balances (
    product_variant_id,
    location_id,
    batch_id
)
WHERE batch_id IS NOT NULL;


-- 3. Lookup indexes.
CREATE INDEX inventory_balances_location_idx
ON inventory_balances (location_id);

CREATE INDEX inventory_balances_variant_idx
ON inventory_balances (product_variant_id);

CREATE INDEX inventory_balances_batch_idx
ON inventory_balances (batch_id)
WHERE batch_id IS NOT NULL;


-- 4. Enforce batch requirement according to tracking policy.
CREATE OR REPLACE FUNCTION validate_inventory_balance_policy()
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

    IF current_policy IN ('BATCH', 'BATCH_EXPIRY')
       AND NEW.batch_id IS NULL THEN
        RAISE EXCEPTION
            'A batch is required for this product variant';
    END IF;

    IF current_policy IN ('QUANTITY', 'SERIAL')
       AND NEW.batch_id IS NOT NULL THEN
        RAISE EXCEPTION
            'This product variant cannot use inventory batches';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_balances_policy_trigger
BEFORE INSERT OR UPDATE OF product_variant_id, batch_id
ON inventory_balances
FOR EACH ROW
EXECUTE FUNCTION validate_inventory_balance_policy();
