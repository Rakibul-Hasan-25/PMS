
-- =========================================================
-- 028: Stock transfer items
-- =========================================================

CREATE TABLE stock_transfer_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    transfer_id UUID NOT NULL
        REFERENCES stock_transfers(id) ON DELETE RESTRICT,

    line_number INTEGER NOT NULL,

    product_variant_id UUID NOT NULL,

    batch_id UUID,

    -- Required for SERIAL tracking; null for other policies.
    inventory_serial_id UUID,

    unit_id UUID NOT NULL,

    quantity NUMERIC(20, 8) NOT NULL
        CHECK (quantity > 0),

    conversion_factor NUMERIC(20, 8) NOT NULL
        CHECK (conversion_factor > 0),

    base_quantity NUMERIC(20, 8)
        GENERATED ALWAYS AS (
            quantity * conversion_factor
        ) STORED,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_transfer_items_line_unique
        UNIQUE (transfer_id, line_number),

    CONSTRAINT stock_transfer_items_unit_fk
        FOREIGN KEY (product_variant_id, unit_id)
        REFERENCES product_variant_units (
            product_variant_id,
            unit_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT stock_transfer_items_batch_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (
            id,
            product_variant_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT stock_transfer_items_serial_fk
        FOREIGN KEY (inventory_serial_id, product_variant_id)
        REFERENCES inventory_serials (
            id,
            product_variant_id
        )
        ON DELETE RESTRICT
);

CREATE INDEX stock_transfer_items_transfer_idx
ON stock_transfer_items (transfer_id);

CREATE INDEX stock_transfer_items_variant_idx
ON stock_transfer_items (product_variant_id);

CREATE INDEX stock_transfer_items_batch_idx
ON stock_transfer_items (batch_id)
WHERE batch_id IS NOT NULL;

CREATE INDEX stock_transfer_items_serial_idx
ON stock_transfer_items (inventory_serial_id)
WHERE inventory_serial_id IS NOT NULL;


-- Validate tracking policy and ensure a serial is at the source.
CREATE OR REPLACE FUNCTION validate_stock_transfer_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
    transfer_status TEXT;
    source_id UUID;
    serial_location_id UUID;
    serial_status TEXT;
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

    SELECT status, source_location_id
    INTO transfer_status, source_id
    FROM stock_transfers
    WHERE id = NEW.transfer_id;

    IF transfer_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Transfer items can only be changed while the transfer is a draft';
    END IF;

    IF current_policy IN ('BATCH', 'BATCH_EXPIRY') THEN
        IF NEW.batch_id IS NULL THEN
            RAISE EXCEPTION
                'A batch is required for this product variant';
        END IF;
    ELSE
        IF NEW.batch_id IS NOT NULL THEN
            RAISE EXCEPTION
                'This product variant cannot use inventory batches';
        END IF;
    END IF;

    IF current_policy = 'SERIAL' THEN
        IF NEW.inventory_serial_id IS NULL THEN
            RAISE EXCEPTION
                'A serial number is required for serial-tracked products';
        END IF;

        IF NEW.quantity <> 1 OR NEW.conversion_factor <> 1 THEN
            RAISE EXCEPTION
                'Each serial-tracked transfer item must represent exactly one base unit';
        END IF;

        SELECT current_location_id, serial_status
        INTO serial_location_id, serial_status
        FROM inventory_serials
        WHERE id = NEW.inventory_serial_id
          AND product_variant_id = NEW.product_variant_id;

        IF serial_status IS DISTINCT FROM 'AVAILABLE' THEN
            RAISE EXCEPTION
                'Only available serial numbers can be transferred';
        END IF;

        IF serial_location_id IS DISTINCT FROM source_id THEN
            RAISE EXCEPTION
                'The serial number is not currently at the transfer source location';
        END IF;

    ELSE
        IF NEW.inventory_serial_id IS NOT NULL THEN
            RAISE EXCEPTION
                'Serial numbers cannot be attached to non-serial-tracked products';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER stock_transfer_items_validate_trigger
BEFORE INSERT OR UPDATE
ON stock_transfer_items
FOR EACH ROW
EXECUTE FUNCTION validate_stock_transfer_item();


-- Prevent item deletion after submission.
CREATE OR REPLACE FUNCTION guard_stock_transfer_item_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    transfer_status TEXT;
BEGIN
    SELECT status
    INTO transfer_status
    FROM stock_transfers
    WHERE id = OLD.transfer_id;

    IF transfer_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Transfer items cannot be deleted after submission';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER stock_transfer_items_delete_guard
BEFORE DELETE
ON stock_transfer_items
FOR EACH ROW
EXECUTE FUNCTION guard_stock_transfer_item_delete();
