
-- =========================================================
-- 022: Purchase items and purchase item serial numbers
-- =========================================================


-- =========================================================
-- 1. PURCHASE ITEMS
-- =========================================================

CREATE TABLE purchase_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    purchase_id UUID NOT NULL
        REFERENCES purchases(id) ON DELETE RESTRICT,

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

    -- Cost per entered purchase unit.
    unit_cost NUMERIC(20, 4) NOT NULL
        CHECK (unit_cost >= 0),

    discount_amount NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (discount_amount >= 0),

    tax_amount NUMERIC(20, 4) NOT NULL DEFAULT 0
        CHECK (tax_amount >= 0),

    line_total NUMERIC(20, 4)
        GENERATED ALWAYS AS (
            quantity * unit_cost
            - discount_amount
            + tax_amount
        ) STORED,

    -- Batch details entered during purchase receiving.
    batch_number TEXT,
    manufacture_date DATE,
    expiry_date DATE,

    -- Connected when the purchase is received.
    batch_id UUID,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT purchase_items_line_number_check
        CHECK (line_number > 0),

    CONSTRAINT purchase_items_discount_check
        CHECK (discount_amount <= quantity * unit_cost),

    CONSTRAINT purchase_items_dates_check
        CHECK (
            manufacture_date IS NULL
            OR expiry_date IS NULL
            OR manufacture_date <= expiry_date
        ),

    CONSTRAINT purchase_items_purchase_line_unique
        UNIQUE (purchase_id, line_number),

    -- Required for purchase-return composite foreign key.
    CONSTRAINT purchase_items_id_purchase_variant_unique
        UNIQUE (id, purchase_id, product_variant_id),

    -- Required for purchase serial-number composite foreign key.
    CONSTRAINT purchase_items_id_variant_unique
        UNIQUE (id, product_variant_id),

    CONSTRAINT purchase_items_variant_unit_fk
        FOREIGN KEY (product_variant_id, unit_id)
        REFERENCES product_variant_units (
            product_variant_id,
            unit_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT purchase_items_batch_variant_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (
            id,
            product_variant_id
        )
        ON DELETE RESTRICT
);


CREATE INDEX purchase_items_purchase_idx
ON purchase_items (purchase_id);

CREATE INDEX purchase_items_variant_idx
ON purchase_items (product_variant_id);

CREATE INDEX purchase_items_batch_idx
ON purchase_items (batch_id)
WHERE batch_id IS NOT NULL;


-- =========================================================
-- 2. VALIDATE PURCHASE ITEM TRACKING POLICY
-- =========================================================

CREATE OR REPLACE FUNCTION validate_purchase_item_tracking()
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
            'Product variant % does not exist',
            NEW.product_variant_id;
    END IF;

    IF current_policy = 'BATCH_EXPIRY' THEN

        IF NULLIF(BTRIM(NEW.batch_number), '') IS NULL THEN
            RAISE EXCEPTION
                'Batch number is required for this product';
        END IF;

        IF NEW.expiry_date IS NULL THEN
            RAISE EXCEPTION
                'Expiry date is required for this product';
        END IF;

    END IF;

    IF current_policy = 'BATCH' THEN

        IF NULLIF(BTRIM(NEW.batch_number), '') IS NULL THEN
            RAISE EXCEPTION
                'Batch number is required for this product';
        END IF;

        IF NEW.expiry_date IS NOT NULL THEN
            RAISE EXCEPTION
                'Expiry tracking is disabled for this product';
        END IF;

    END IF;

    IF current_policy IN ('QUANTITY', 'SERIAL') THEN

        IF NEW.batch_number IS NOT NULL
           OR NEW.manufacture_date IS NOT NULL
           OR NEW.expiry_date IS NOT NULL
           OR NEW.batch_id IS NOT NULL THEN

            RAISE EXCEPTION
                'This tracking policy does not support batch details';

        END IF;

    END IF;

    RETURN NEW;
END;
$$;


CREATE TRIGGER purchase_items_tracking_trigger
BEFORE INSERT OR UPDATE OF
    product_variant_id,
    batch_number,
    manufacture_date,
    expiry_date,
    batch_id
ON purchase_items
FOR EACH ROW
EXECUTE FUNCTION validate_purchase_item_tracking();


-- =========================================================
-- 3. PURCHASE ITEM DRAFT GUARD
-- Items can only be inserted, updated or deleted while
-- their purchase is in DRAFT status.
-- =========================================================

CREATE OR REPLACE FUNCTION guard_purchase_item_draft()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    old_status TEXT;
    new_status TEXT;
BEGIN

    IF TG_OP IN ('UPDATE', 'DELETE') THEN

        SELECT status
        INTO old_status
        FROM purchases
        WHERE id = OLD.purchase_id;

        IF old_status IS DISTINCT FROM 'DRAFT' THEN
            RAISE EXCEPTION
                'Items belonging to a non-draft purchase cannot be changed';
        END IF;

    END IF;


    IF TG_OP IN ('INSERT', 'UPDATE') THEN

        SELECT status
        INTO new_status
        FROM purchases
        WHERE id = NEW.purchase_id;

        IF new_status IS DISTINCT FROM 'DRAFT' THEN
            RAISE EXCEPTION
                'Items can only be added to a draft purchase';
        END IF;

    END IF;


    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;

END;
$$;


CREATE TRIGGER purchase_items_draft_guard
BEFORE INSERT OR UPDATE OR DELETE
ON purchase_items
FOR EACH ROW
EXECUTE FUNCTION guard_purchase_item_draft();


-- =========================================================
-- 4. PURCHASE ITEM SERIAL NUMBERS
-- Serial-tracked products store individual serial numbers.
-- Inventory serial records are connected during receiving.
-- =========================================================

CREATE TABLE purchase_item_serials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    purchase_item_id UUID NOT NULL,

    product_variant_id UUID NOT NULL,

    serial_number TEXT NOT NULL,

    inventory_serial_id UUID,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT purchase_item_serials_item_variant_fk
        FOREIGN KEY (purchase_item_id, product_variant_id)
        REFERENCES purchase_items (id, product_variant_id)
        ON DELETE RESTRICT,

    CONSTRAINT purchase_item_serials_inventory_serial_fk
        FOREIGN KEY (inventory_serial_id, product_variant_id)
        REFERENCES inventory_serials (id, product_variant_id)
        ON DELETE RESTRICT
);


CREATE UNIQUE INDEX purchase_item_serials_number_unique
ON purchase_item_serials (
    product_variant_id,
    UPPER(BTRIM(serial_number))
);

CREATE INDEX purchase_item_serials_item_idx
ON purchase_item_serials (purchase_item_id);

CREATE UNIQUE INDEX purchase_item_serials_inventory_serial_unique
ON purchase_item_serials (inventory_serial_id)
WHERE inventory_serial_id IS NOT NULL;


-- =========================================================
-- 5. VALIDATE SERIAL NUMBER TRACKING POLICY
-- =========================================================

CREATE OR REPLACE FUNCTION validate_purchase_item_serial()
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

    IF current_policy IS DISTINCT FROM 'SERIAL' THEN
        RAISE EXCEPTION
            'Serial numbers can only be added to serial-tracked products';
    END IF;

    IF NULLIF(BTRIM(NEW.serial_number), '') IS NULL THEN
        RAISE EXCEPTION
            'Serial number cannot be empty';
    END IF;

    RETURN NEW;

END;
$$;


CREATE TRIGGER purchase_item_serials_policy_trigger
BEFORE INSERT OR UPDATE OF product_variant_id, serial_number
ON purchase_item_serials
FOR EACH ROW
EXECUTE FUNCTION validate_purchase_item_serial();


-- =========================================================
-- 6. PURCHASE ITEM SERIAL DRAFT GUARD
-- Serial numbers can only be changed while the associated
-- purchase is still in DRAFT status.
-- =========================================================

CREATE OR REPLACE FUNCTION guard_purchase_item_serial_draft()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    old_status TEXT;
    new_status TEXT;
BEGIN

    IF TG_OP IN ('UPDATE', 'DELETE') THEN

        SELECT p.status
        INTO old_status
        FROM purchase_items pi
        JOIN purchases p
            ON p.id = pi.purchase_id
        WHERE pi.id = OLD.purchase_item_id;

        IF old_status IS DISTINCT FROM 'DRAFT' THEN
            RAISE EXCEPTION
                'Serial numbers belonging to a non-draft purchase cannot be changed';
        END IF;

    END IF;


    IF TG_OP IN ('INSERT', 'UPDATE') THEN

        SELECT p.status
        INTO new_status
        FROM purchase_items pi
        JOIN purchases p
            ON p.id = pi.purchase_id
        WHERE pi.id = NEW.purchase_item_id;

        IF new_status IS DISTINCT FROM 'DRAFT' THEN
            RAISE EXCEPTION
                'Serial numbers can only be added to a draft purchase';
        END IF;

    END IF;


    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;

END;
$$;


CREATE TRIGGER purchase_item_serials_draft_guard
BEFORE INSERT OR UPDATE OR DELETE
ON purchase_item_serials
FOR EACH ROW
EXECUTE FUNCTION guard_purchase_item_serial_draft();
