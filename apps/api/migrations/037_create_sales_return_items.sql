-- =========================================================
-- 037: Sales return items
-- =========================================================

ALTER TABLE sale_items
ADD CONSTRAINT sale_items_id_sale_variant_unique
UNIQUE (id, sale_id, product_variant_id);


CREATE TABLE sales_return_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    sales_return_id UUID NOT NULL
        REFERENCES sales_returns(id) ON DELETE RESTRICT,

    sale_item_id UUID NOT NULL,

    product_variant_id UUID NOT NULL,

    batch_id UUID,

    unit_id UUID NOT NULL,

    quantity NUMERIC(20, 8) NOT NULL
        CHECK (quantity > 0),

    conversion_factor NUMERIC(20, 8) NOT NULL
        CHECK (conversion_factor > 0),

    base_quantity NUMERIC(20, 8)
        GENERATED ALWAYS AS (
            quantity * conversion_factor
        ) STORED,

    -- Refund value for one original sale unit.
    unit_refund_amount NUMERIC(20, 4) NOT NULL
        CHECK (unit_refund_amount >= 0),

    line_total NUMERIC(20, 4)
        GENERATED ALWAYS AS (
            ROUND(quantity * unit_refund_amount, 4)
        ) STORED,

    disposition TEXT NOT NULL DEFAULT 'RESTOCK'
        CHECK (
            disposition IN ('RESTOCK', 'DAMAGED')
        ),

    reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sales_return_items_original_item_fk
        FOREIGN KEY (sale_item_id, product_variant_id)
        REFERENCES sale_items (id, product_variant_id)
        ON DELETE RESTRICT,

    CONSTRAINT sales_return_items_batch_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (id, product_variant_id)
        ON DELETE RESTRICT,

    CONSTRAINT sales_return_items_unit_fk
        FOREIGN KEY (product_variant_id, unit_id)
        REFERENCES product_variant_units (
            product_variant_id,
            unit_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT sales_return_items_id_sale_item_variant_unique
        UNIQUE (id, sale_item_id, product_variant_id),

    CONSTRAINT sales_return_items_return_sale_item_fk
        FOREIGN KEY (sales_return_id)
        REFERENCES sales_returns(id)
        ON DELETE RESTRICT
);

CREATE INDEX sales_return_items_return_idx
ON sales_return_items (sales_return_id);

CREATE INDEX sales_return_items_original_item_idx
ON sales_return_items (sale_item_id);

CREATE INDEX sales_return_items_variant_idx
ON sales_return_items (product_variant_id);

CREATE INDEX sales_return_items_batch_idx
ON sales_return_items (batch_id)
WHERE batch_id IS NOT NULL;


-- Validate original sale line, tracking policy and return quantity.
CREATE OR REPLACE FUNCTION validate_sales_return_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    return_status TEXT;
    original_sale_id UUID;

    original_unit_id UUID;
    original_batch_id UUID;
    original_factor NUMERIC(20, 8);
    original_quantity NUMERIC(20, 8);
    original_base_quantity NUMERIC(20, 8);
    original_line_total NUMERIC(20, 4);

    current_policy TEXT;

    previously_returned NUMERIC(20, 8);
    current_returned NUMERIC(20, 8);
BEGIN
    SELECT status, sale_id
    INTO return_status, original_sale_id
    FROM sales_returns
    WHERE id = NEW.sales_return_id;

    IF return_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Return items can only be changed while the return is a draft';
    END IF;

    SELECT
        si.unit_id,
        si.batch_id,
        si.conversion_factor,
        si.quantity,
        si.base_quantity,
        si.line_total,
        pv.tracking_policy
    INTO
        original_unit_id,
        original_batch_id,
        original_factor,
        original_quantity,
        original_base_quantity,
        original_line_total,
        current_policy
    FROM sale_items si
    JOIN product_variants pv
      ON pv.id = si.product_variant_id
    WHERE si.id = NEW.sale_item_id
      AND si.product_variant_id = NEW.product_variant_id
      AND si.sale_id = original_sale_id
    FOR UPDATE OF si;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'The original sale item does not belong to this sale';
    END IF;

    IF NEW.unit_id IS DISTINCT FROM original_unit_id THEN
        RAISE EXCEPTION
            'A return must use the original sale unit';
    END IF;

    IF NEW.conversion_factor IS DISTINCT FROM original_factor THEN
        RAISE EXCEPTION
            'A return must use the original unit conversion factor';
    END IF;

    IF NEW.batch_id IS DISTINCT FROM original_batch_id THEN
        RAISE EXCEPTION
            'A return must use the original sale batch';
    END IF;

    IF NEW.unit_refund_amount >
       ROUND(original_line_total / original_quantity, 4) THEN
        RAISE EXCEPTION
            'The return unit refund cannot exceed the original net sale value';
    END IF;

    IF current_policy IN ('BATCH', 'BATCH_EXPIRY')
       AND NEW.batch_id IS NULL THEN
        RAISE EXCEPTION
            'A batch is required for this returned product';
    END IF;

    IF current_policy IN ('QUANTITY', 'SERIAL')
       AND NEW.batch_id IS NOT NULL THEN
        RAISE EXCEPTION
            'This product tracking policy does not use batches';
    END IF;

    IF current_policy = 'SERIAL'
       AND (
           NEW.quantity <> 1
           OR NEW.conversion_factor <> 1
       ) THEN
        RAISE EXCEPTION
            'A serial-tracked return line must represent exactly one base unit';
    END IF;

    SELECT COALESCE(SUM(sri.base_quantity), 0)
    INTO previously_returned
    FROM sales_return_items sri
    JOIN sales_returns sr
      ON sr.id = sri.sales_return_id
    WHERE sri.sale_item_id = NEW.sale_item_id
      AND sr.status = 'POSTED';

    SELECT COALESCE(SUM(base_quantity), 0)
    INTO current_returned
    FROM sales_return_items
    WHERE sale_item_id = NEW.sale_item_id
      AND sales_return_id = NEW.sales_return_id
      AND (TG_OP = 'INSERT' OR id <> NEW.id);

    IF previously_returned
       + current_returned
       + NEW.base_quantity
       > original_base_quantity THEN
        RAISE EXCEPTION
            'Return quantity exceeds the remaining quantity from the original sale';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_return_items_validate_trigger
BEFORE INSERT OR UPDATE
ON sales_return_items
FOR EACH ROW
EXECUTE FUNCTION validate_sales_return_item();


CREATE OR REPLACE FUNCTION guard_sales_return_item_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    return_status TEXT;
BEGIN
    SELECT status
    INTO return_status
    FROM sales_returns
    WHERE id = OLD.sales_return_id;

    IF return_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Return items cannot be deleted after the return leaves draft status';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER sales_return_items_delete_guard
BEFORE DELETE
ON sales_return_items
FOR EACH ROW
EXECUTE FUNCTION guard_sales_return_item_delete();