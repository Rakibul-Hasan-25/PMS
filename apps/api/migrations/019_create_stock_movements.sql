
-- =========================================================
-- 019: Stock movement ledger
--
-- Every inventory change is recorded as an immutable movement.
-- Positive quantity_delta = stock in.
-- Negative quantity_delta = stock out.
--
-- inventory_balances is updated automatically by a trigger.
-- =========================================================


-- 1. Stock movement ledger
CREATE TABLE stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL
        REFERENCES product_variants(id) ON DELETE RESTRICT,

    location_id UUID NOT NULL
        REFERENCES inventory_locations(id) ON DELETE RESTRICT,

    batch_id UUID,

    movement_type TEXT NOT NULL
        CHECK (
            movement_type IN (
                'OPENING_STOCK',
                'PURCHASE_RECEIPT',
                'SALE',
                'SALE_RETURN',
                'PURCHASE_RETURN',
                'ADJUSTMENT_IN',
                'ADJUSTMENT_OUT',
                'TRANSFER_IN',
                'TRANSFER_OUT',
                'DAMAGE',
                'EXPIRED',
                'CORRECTION'
            )
        ),

    -- Signed quantity in the variant's base unit.
    quantity_delta NUMERIC(20, 8) NOT NULL
        CHECK (quantity_delta <> 0),

    -- Optional transaction-unit snapshot.
    entered_quantity NUMERIC(20, 8),
    unit_id UUID
        REFERENCES units(id) ON DELETE RESTRICT,

    unit_conversion_factor NUMERIC(20, 8),

    -- Optional historical cost per base unit.
    unit_cost NUMERIC(20, 4)
        CHECK (unit_cost IS NULL OR unit_cost >= 0),

    -- Reference to the originating business transaction.
    -- These are polymorphic references, so no FK is applied here.
    reference_type TEXT,
    reference_id UUID,

    -- Prevents duplicate posting when a request is retried.
    idempotency_key UUID,

    notes TEXT,

    created_by UUID,

    moved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_movements_batch_variant_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (id, product_variant_id)
        ON DELETE RESTRICT,

    CONSTRAINT stock_movements_unit_snapshot_check
        CHECK (
            (
                entered_quantity IS NULL
                AND unit_id IS NULL
                AND unit_conversion_factor IS NULL
            )
            OR
            (
                entered_quantity > 0
                AND unit_id IS NOT NULL
                AND unit_conversion_factor > 0
            )
        ),

    CONSTRAINT stock_movements_reference_check
        CHECK (
            (reference_type IS NULL AND reference_id IS NULL)
            OR
            (reference_type IS NOT NULL AND reference_id IS NOT NULL)
        )
);


-- 2. Indexes
CREATE INDEX stock_movements_variant_idx
ON stock_movements (product_variant_id, moved_at DESC);

CREATE INDEX stock_movements_location_idx
ON stock_movements (location_id, moved_at DESC);

CREATE INDEX stock_movements_batch_idx
ON stock_movements (batch_id)
WHERE batch_id IS NOT NULL;

CREATE INDEX stock_movements_reference_idx
ON stock_movements (reference_type, reference_id)
WHERE reference_id IS NOT NULL;

CREATE INDEX stock_movements_type_idx
ON stock_movements (movement_type, moved_at DESC);

CREATE UNIQUE INDEX stock_movements_idempotency_unique
ON stock_movements (idempotency_key)
WHERE idempotency_key IS NOT NULL;


-- 3. Validate movement tracking policy
CREATE OR REPLACE FUNCTION validate_stock_movement_policy()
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

    IF current_policy IS NULL THEN
        RAISE EXCEPTION
            'Product variant does not exist';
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

    RETURN NEW;
END;
$$;

CREATE TRIGGER stock_movements_policy_trigger
BEFORE INSERT ON stock_movements
FOR EACH ROW
EXECUTE FUNCTION validate_stock_movement_policy();


-- 4. Automatically update inventory balances after a movement.
CREATE OR REPLACE FUNCTION apply_stock_movement_to_balance()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN

    -- Batch-tracked stock.
    IF NEW.batch_id IS NOT NULL THEN

        INSERT INTO inventory_balances (
            product_variant_id,
            location_id,
            batch_id,
            on_hand_quantity
        )
        VALUES (
            NEW.product_variant_id,
            NEW.location_id,
            NEW.batch_id,
            NEW.quantity_delta
        )
        ON CONFLICT (
            product_variant_id,
            location_id,
            batch_id
        )
        WHERE batch_id IS NOT NULL
        DO UPDATE SET
            on_hand_quantity =
                inventory_balances.on_hand_quantity
                + EXCLUDED.on_hand_quantity,
            updated_at = NOW();

    -- Non-batch-tracked stock.
    ELSE

        INSERT INTO inventory_balances (
            product_variant_id,
            location_id,
            batch_id,
            on_hand_quantity
        )
        VALUES (
            NEW.product_variant_id,
            NEW.location_id,
            NULL,
            NEW.quantity_delta
        )
        ON CONFLICT (
            product_variant_id,
            location_id
        )
        WHERE batch_id IS NULL
        DO UPDATE SET
            on_hand_quantity =
                inventory_balances.on_hand_quantity
                + EXCLUDED.on_hand_quantity,
            updated_at = NOW();

    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER stock_movements_balance_trigger
AFTER INSERT ON stock_movements
FOR EACH ROW
EXECUTE FUNCTION apply_stock_movement_to_balance();


-- 5. Prevent editing or deleting posted stock movements.
CREATE OR REPLACE FUNCTION prevent_stock_movement_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'Stock movements are immutable. Create a reversal movement instead.';
END;
$$;

CREATE TRIGGER stock_movements_immutable_trigger
BEFORE UPDATE OR DELETE ON stock_movements
FOR EACH ROW
EXECUTE FUNCTION prevent_stock_movement_mutation();


-- 6. Prevent truncating the stock movement ledger.
CREATE OR REPLACE FUNCTION prevent_stock_movement_truncate()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'The stock movement ledger cannot be truncated.';
END;
$$;

CREATE TRIGGER stock_movements_no_truncate_trigger
BEFORE TRUNCATE ON stock_movements
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_stock_movement_truncate();
