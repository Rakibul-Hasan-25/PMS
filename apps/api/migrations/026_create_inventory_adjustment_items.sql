
-- =========================================================
-- 026: Inventory adjustment items
-- =========================================================

CREATE TABLE inventory_adjustment_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    adjustment_id UUID NOT NULL
        REFERENCES inventory_adjustments(id) ON DELETE RESTRICT,

    line_number INTEGER NOT NULL,

    product_variant_id UUID NOT NULL,

    location_id UUID NOT NULL
        REFERENCES inventory_locations(id) ON DELETE RESTRICT,

    batch_id UUID,

    adjustment_direction TEXT NOT NULL
        CHECK (
            adjustment_direction IN ('INCREASE', 'DECREASE')
        ),

    unit_id UUID NOT NULL,

    quantity NUMERIC(20, 8) NOT NULL
        CHECK (quantity > 0),

    conversion_factor NUMERIC(20, 8) NOT NULL
        CHECK (conversion_factor > 0),

    base_quantity NUMERIC(20, 8)
        GENERATED ALWAYS AS (
            quantity * conversion_factor
        ) STORED,

    reason TEXT NOT NULL,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT inventory_adjustment_items_line_unique
        UNIQUE (adjustment_id, line_number),

    CONSTRAINT inventory_adjustment_items_id_variant_unique
        UNIQUE (id, product_variant_id),

    CONSTRAINT inventory_adjustment_items_unit_fk
        FOREIGN KEY (product_variant_id, unit_id)
        REFERENCES product_variant_units (
            product_variant_id,
            unit_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT inventory_adjustment_items_batch_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (
            id,
            product_variant_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT inventory_adjustment_items_reason_check
        CHECK (LENGTH(BTRIM(reason)) > 0)
);

CREATE INDEX inventory_adjustment_items_adjustment_idx
ON inventory_adjustment_items (adjustment_id);

CREATE INDEX inventory_adjustment_items_variant_idx
ON inventory_adjustment_items (product_variant_id);

CREATE INDEX inventory_adjustment_items_location_idx
ON inventory_adjustment_items (location_id);

CREATE INDEX inventory_adjustment_items_batch_idx
ON inventory_adjustment_items (batch_id)
WHERE batch_id IS NOT NULL;


-- Validate tracking policy and batch requirements.
CREATE OR REPLACE FUNCTION validate_inventory_adjustment_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
    adjustment_status TEXT;
BEGIN
    SELECT tracking_policy
    INTO current_policy
    FROM product_variants
    WHERE id = NEW.product_variant_id;

    IF current_policy IS NULL THEN
        RAISE EXCEPTION
            'Product variant % does not exist',
            NEW.product_variant_id;
    END IF;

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

    IF current_policy = 'SERIAL' THEN
        RAISE EXCEPTION
            'Serial-tracked adjustments require individual serial reconciliation and are not supported by this adjustment workflow';
    END IF;

    SELECT status
    INTO adjustment_status
    FROM inventory_adjustments
    WHERE id = NEW.adjustment_id;

    IF adjustment_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Adjustment items can only be changed while the adjustment is a draft';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_adjustment_items_validate_trigger
BEFORE INSERT OR UPDATE
ON inventory_adjustment_items
FOR EACH ROW
EXECUTE FUNCTION validate_inventory_adjustment_item();


-- Prevent changes to items after submission.
CREATE OR REPLACE FUNCTION guard_inventory_adjustment_item_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    adjustment_status TEXT;
BEGIN
    SELECT status
    INTO adjustment_status
    FROM inventory_adjustments
    WHERE id = OLD.adjustment_id;

    IF adjustment_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Adjustment items cannot be deleted after submission';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER inventory_adjustment_items_delete_guard
BEFORE DELETE
ON inventory_adjustment_items
FOR EACH ROW
EXECUTE FUNCTION guard_inventory_adjustment_item_delete();
