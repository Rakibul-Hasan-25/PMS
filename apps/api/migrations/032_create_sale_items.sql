
-- =========================================================
-- 032: Sale items
-- =========================================================

CREATE TABLE sale_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    sale_id UUID NOT NULL
        REFERENCES sales(id) ON DELETE RESTRICT,

    line_number INTEGER NOT NULL,

    product_variant_id UUID NOT NULL,

    unit_id UUID NOT NULL,

    quantity NUMERIC(20, 8) NOT NULL
        CHECK (quantity > 0),

    conversion_factor NUMERIC(20, 8) NOT NULL
        CHECK (conversion_factor > 0),

    base_quantity NUMERIC(20, 8)
        GENERATED ALWAYS AS (
            quantity * conversion_factor
        ) STORED,

    -- Selling price for one entered unit, captured at sale time.
    unit_price NUMERIC(20, 4) NOT NULL
        CHECK (unit_price >= 0),

    gross_amount NUMERIC(20, 4)
        GENERATED ALWAYS AS (
            quantity * unit_price
        ) STORED,

    discount_amount NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (discount_amount >= 0),

    tax_amount NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (tax_amount >= 0),

    line_total NUMERIC(20, 4)
        GENERATED ALWAYS AS (
            quantity * unit_price
            - discount_amount
            + tax_amount
        ) STORED,

    batch_id UUID,

    -- Optional cost snapshot for later profit reporting.
    unit_cost NUMERIC(20, 4)
        CHECK (unit_cost IS NULL OR unit_cost >= 0),

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sale_items_line_unique
        UNIQUE (sale_id, line_number),

    CONSTRAINT sale_items_id_variant_unique
        UNIQUE (id, product_variant_id),

    CONSTRAINT sale_items_unit_fk
        FOREIGN KEY (product_variant_id, unit_id)
        REFERENCES product_variant_units (
            product_variant_id,
            unit_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT sale_items_batch_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (
            id,
            product_variant_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT sale_items_discount_check
        CHECK (
            discount_amount <= quantity * unit_price
        )
);

CREATE INDEX sale_items_sale_idx
ON sale_items (sale_id);

CREATE INDEX sale_items_variant_idx
ON sale_items (product_variant_id);

CREATE INDEX sale_items_batch_idx
ON sale_items (batch_id)
WHERE batch_id IS NOT NULL;


-- Validate product tracking policy and draft status.
CREATE OR REPLACE FUNCTION validate_sale_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
    sale_status TEXT;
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

    SELECT status
    INTO sale_status
    FROM sales
    WHERE id = NEW.sale_id;

    IF sale_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Sale items can only be changed while the sale is a draft';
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
        IF NEW.quantity <> 1 OR NEW.conversion_factor <> 1 THEN
            RAISE EXCEPTION
                'Serial-tracked sale lines must represent one base unit per line';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sale_items_validate_trigger
BEFORE INSERT OR UPDATE
ON sale_items
FOR EACH ROW
EXECUTE FUNCTION validate_sale_item();


CREATE OR REPLACE FUNCTION guard_sale_item_delete()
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
            'Sale items cannot be deleted after the sale leaves draft status';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER sale_items_delete_guard
BEFORE DELETE
ON sale_items
FOR EACH ROW
EXECUTE FUNCTION guard_sale_item_delete();
