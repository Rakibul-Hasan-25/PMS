
-- =========================================================
-- 024: Purchase returns and purchase return items
-- Returns are linked to the original received purchase.
-- Stock is reduced through stock_movements when posted.
-- =========================================================

CREATE TABLE purchase_returns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    return_number VARCHAR(50) NOT NULL UNIQUE,

    purchase_id UUID NOT NULL,
    supplier_id UUID NOT NULL,

    return_date DATE NOT NULL DEFAULT CURRENT_DATE,

    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (
            status IN (
                'DRAFT',
                'POSTED',
                'CANCELLED'
            )
        ),

    reason TEXT,
    notes TEXT,

    subtotal NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (subtotal >= 0),

    created_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    posted_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    posted_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT purchase_returns_purchase_supplier_fk
        FOREIGN KEY (purchase_id, supplier_id)
        REFERENCES purchases (id, supplier_id)
        ON DELETE RESTRICT,

    CONSTRAINT purchase_returns_id_purchase_unique
        UNIQUE (id, purchase_id),

    CONSTRAINT purchase_returns_posted_at_check
        CHECK (
            status <> 'POSTED'
            OR posted_at IS NOT NULL
        )
);

CREATE INDEX purchase_returns_purchase_idx
ON purchase_returns (purchase_id);

CREATE INDEX purchase_returns_supplier_idx
ON purchase_returns (supplier_id, return_date DESC);

CREATE INDEX purchase_returns_status_idx
ON purchase_returns (status, return_date DESC);


-- A return can only be created for a received purchase.
CREATE OR REPLACE FUNCTION validate_purchase_return_header()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    purchase_status TEXT;
BEGIN
    SELECT status
    INTO purchase_status
    FROM purchases
    WHERE id = NEW.purchase_id
      AND supplier_id = NEW.supplier_id;

    IF purchase_status IS DISTINCT FROM 'RECEIVED' THEN
        RAISE EXCEPTION
            'A supplier return requires an originally received purchase';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER purchase_returns_validate_trigger
BEFORE INSERT OR UPDATE OF purchase_id, supplier_id
ON purchase_returns
FOR EACH ROW
EXECUTE FUNCTION validate_purchase_return_header();


-- Return line items.
CREATE TABLE purchase_return_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    purchase_return_id UUID NOT NULL,
    purchase_id UUID NOT NULL,

    purchase_item_id UUID NOT NULL,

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

    -- Cost per base unit, copied from the original purchase line.
    unit_cost_per_base_unit NUMERIC(20, 4) NOT NULL
        CHECK (unit_cost_per_base_unit >= 0),

    line_total NUMERIC(20, 4)
        GENERATED ALWAYS AS (
            quantity * conversion_factor * unit_cost_per_base_unit
        ) STORED,

    reason TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT purchase_return_items_return_purchase_fk
        FOREIGN KEY (purchase_return_id, purchase_id)
        REFERENCES purchase_returns (id, purchase_id)
        ON DELETE RESTRICT,

    CONSTRAINT purchase_return_items_original_purchase_item_fk
        FOREIGN KEY (
            purchase_item_id,
            purchase_id,
            product_variant_id
        )
        REFERENCES purchase_items (
            id,
            purchase_id,
            product_variant_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT purchase_return_items_variant_unit_fk
        FOREIGN KEY (product_variant_id, unit_id)
        REFERENCES product_variant_units (
            product_variant_id,
            unit_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT purchase_return_items_batch_variant_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (
            id,
            product_variant_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT purchase_return_items_id_variant_unique
        UNIQUE (id, product_variant_id)
);

CREATE INDEX purchase_return_items_return_idx
ON purchase_return_items (purchase_return_id);

CREATE INDEX purchase_return_items_original_item_idx
ON purchase_return_items (purchase_item_id);

CREATE INDEX purchase_return_items_variant_idx
ON purchase_return_items (product_variant_id);

CREATE INDEX purchase_return_items_batch_idx
ON purchase_return_items (batch_id)
WHERE batch_id IS NOT NULL;


-- Ensure the return item uses the same batch as the original purchase line.
CREATE OR REPLACE FUNCTION validate_purchase_return_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    original_batch_id UUID;
    original_status TEXT;
    return_status TEXT;
BEGIN
    SELECT pi.batch_id, p.status
    INTO original_batch_id, original_status
    FROM purchase_items pi
    JOIN purchases p
      ON p.id = pi.purchase_id
    WHERE pi.id = NEW.purchase_item_id
      AND pi.purchase_id = NEW.purchase_id
      AND pi.product_variant_id = NEW.product_variant_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION
            'Original purchase item was not found';
    END IF;

    IF original_status <> 'RECEIVED' THEN
        RAISE EXCEPTION
            'Only items from received purchases can be returned';
    END IF;

    IF NEW.batch_id IS DISTINCT FROM original_batch_id THEN
        RAISE EXCEPTION
            'The returned batch must match the original purchase item batch';
    END IF;

    SELECT status
    INTO return_status
    FROM purchase_returns
    WHERE id = NEW.purchase_return_id
      AND purchase_id = NEW.purchase_id;

    IF return_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Return items can only be changed while the return is a draft';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER purchase_return_items_validate_trigger
BEFORE INSERT OR UPDATE
ON purchase_return_items
FOR EACH ROW
EXECUTE FUNCTION validate_purchase_return_item();
