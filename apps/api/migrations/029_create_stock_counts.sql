
-- =========================================================
-- 029: Stock counts and stock count items
-- system_quantity is a snapshot in the product base unit.
-- counted_quantity is entered in the selected count unit.
-- =========================================================

CREATE TABLE stock_counts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    count_number VARCHAR(50) NOT NULL UNIQUE,

    count_date DATE NOT NULL DEFAULT CURRENT_DATE,

    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (
            status IN (
                'DRAFT',
                'IN_PROGRESS',
                'SUBMITTED',
                'APPROVED',
                'REJECTED',
                'POSTED',
                'CANCELLED'
            )
        ),

    notes TEXT,

    created_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    started_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    started_at TIMESTAMPTZ,

    submitted_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    submitted_at TIMESTAMPTZ,

    approved_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    approved_at TIMESTAMPTZ,

    rejected_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    rejected_at TIMESTAMPTZ,

    rejection_reason TEXT,

    posted_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    posted_at TIMESTAMPTZ,

    cancelled_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    cancelled_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_counts_start_check
        CHECK (
            status NOT IN (
                'IN_PROGRESS',
                'SUBMITTED',
                'APPROVED',
                'REJECTED',
                'POSTED'
            )
            OR (
                started_by IS NOT NULL
                AND started_at IS NOT NULL
            )
        ),

    CONSTRAINT stock_counts_submission_check
        CHECK (
            status NOT IN (
                'SUBMITTED',
                'APPROVED',
                'REJECTED',
                'POSTED'
            )
            OR (
                submitted_by IS NOT NULL
                AND submitted_at IS NOT NULL
            )
        ),

    CONSTRAINT stock_counts_approval_check
        CHECK (
            status NOT IN ('APPROVED', 'POSTED')
            OR (
                approved_by IS NOT NULL
                AND approved_at IS NOT NULL
            )
        ),

    CONSTRAINT stock_counts_rejection_check
        CHECK (
            status <> 'REJECTED'
            OR (
                rejected_by IS NOT NULL
                AND rejected_at IS NOT NULL
                AND NULLIF(BTRIM(rejection_reason), '') IS NOT NULL
            )
        ),

    CONSTRAINT stock_counts_posted_check
        CHECK (
            status <> 'POSTED'
            OR (
                posted_by IS NOT NULL
                AND posted_at IS NOT NULL
            )
        ),

    CONSTRAINT stock_counts_cancelled_check
        CHECK (
            status <> 'CANCELLED'
            OR (
                cancelled_by IS NOT NULL
                AND cancelled_at IS NOT NULL
            )
        )
);

CREATE INDEX stock_counts_status_idx
ON stock_counts (status, count_date DESC);

CREATE INDEX stock_counts_date_idx
ON stock_counts (count_date DESC);

CREATE INDEX stock_counts_created_by_idx
ON stock_counts (created_by, created_at DESC);


-- Validate stock count workflow.
CREATE OR REPLACE FUNCTION validate_stock_count_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'DRAFT'
       AND NEW.status IN ('IN_PROGRESS', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'IN_PROGRESS'
       AND NEW.status IN ('SUBMITTED', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'SUBMITTED'
       AND NEW.status IN ('APPROVED', 'REJECTED') THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'REJECTED'
       AND NEW.status IN ('IN_PROGRESS', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'APPROVED'
       AND NEW.status = 'POSTED' THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION
        'Invalid stock count status transition: % -> %',
        OLD.status,
        NEW.status;
END;
$$;

CREATE TRIGGER stock_counts_status_trigger
BEFORE UPDATE OF status
ON stock_counts
FOR EACH ROW
EXECUTE FUNCTION validate_stock_count_status();


-- Protect posted stock counts.
CREATE OR REPLACE FUNCTION protect_posted_stock_count()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'POSTED' THEN
            RAISE EXCEPTION
                'Posted stock counts cannot be deleted';
        END IF;

        RETURN OLD;
    END IF;

    IF OLD.status = 'POSTED'
       AND NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION
            'Posted stock counts are immutable';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER stock_counts_immutable_trigger
BEFORE UPDATE OR DELETE
ON stock_counts
FOR EACH ROW
EXECUTE FUNCTION protect_posted_stock_count();


-- =========================================================
-- Stock count items
-- =========================================================

CREATE TABLE stock_count_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    stock_count_id UUID NOT NULL
        REFERENCES stock_counts(id) ON DELETE RESTRICT,

    product_variant_id UUID NOT NULL,

    location_id UUID NOT NULL
        REFERENCES inventory_locations(id) ON DELETE RESTRICT,

    batch_id UUID,

    -- Captured from inventory_balances when the count item
    -- is created. This value is always in the product base unit.
    system_quantity NUMERIC(20, 8) NOT NULL
        CHECK (system_quantity >= 0),

    -- Physical quantity entered in the selected count unit.
    counted_quantity NUMERIC(20, 8) NOT NULL
        CHECK (counted_quantity >= 0),

    unit_id UUID NOT NULL,

    conversion_factor NUMERIC(20, 8) NOT NULL
        CHECK (conversion_factor > 0),

    counted_base_quantity NUMERIC(20, 8)
        GENERATED ALWAYS AS (
            counted_quantity * conversion_factor
        ) STORED,

    variance_quantity NUMERIC(20, 8)
        GENERATED ALWAYS AS (
            (counted_quantity * conversion_factor)
            - system_quantity
        ) STORED,

    notes TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_count_items_unit_fk
        FOREIGN KEY (product_variant_id, unit_id)
        REFERENCES product_variant_units (
            product_variant_id,
            unit_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT stock_count_items_batch_fk
        FOREIGN KEY (batch_id, product_variant_id)
        REFERENCES inventory_batches (
            id,
            product_variant_id
        )
        ON DELETE RESTRICT
);


-- One count row per non-batch-tracked product/location.
CREATE UNIQUE INDEX stock_count_items_without_batch_unique
ON stock_count_items (
    stock_count_id,
    product_variant_id,
    location_id
)
WHERE batch_id IS NULL;


-- One count row per batch/location for batch-tracked products.
CREATE UNIQUE INDEX stock_count_items_with_batch_unique
ON stock_count_items (
    stock_count_id,
    product_variant_id,
    location_id,
    batch_id
)
WHERE batch_id IS NOT NULL;


CREATE INDEX stock_count_items_count_idx
ON stock_count_items (stock_count_id);

CREATE INDEX stock_count_items_variant_idx
ON stock_count_items (product_variant_id);

CREATE INDEX stock_count_items_location_idx
ON stock_count_items (location_id);

CREATE INDEX stock_count_items_batch_idx
ON stock_count_items (batch_id)
WHERE batch_id IS NOT NULL;


-- Validate count item tracking and editing workflow.
CREATE OR REPLACE FUNCTION validate_stock_count_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
    count_status TEXT;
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
            'Serial-tracked products require individual serial-number counting and are not supported by this quantity count workflow';
    END IF;

    SELECT status
    INTO count_status
    FROM stock_counts
    WHERE id = NEW.stock_count_id;

    IF count_status NOT IN ('DRAFT', 'IN_PROGRESS') THEN
        RAISE EXCEPTION
            'Stock count items can only be changed while the count is a draft or in progress';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER stock_count_items_validate_trigger
BEFORE INSERT OR UPDATE
ON stock_count_items
FOR EACH ROW
EXECUTE FUNCTION validate_stock_count_item();


-- Prevent deleting count items after submission.
CREATE OR REPLACE FUNCTION guard_stock_count_item_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    count_status TEXT;
BEGIN
    SELECT status
    INTO count_status
    FROM stock_counts
    WHERE id = OLD.stock_count_id;

    IF count_status NOT IN ('DRAFT', 'IN_PROGRESS') THEN
        RAISE EXCEPTION
            'Stock count items cannot be deleted after submission';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER stock_count_items_delete_guard
BEFORE DELETE
ON stock_count_items
FOR EACH ROW
EXECUTE FUNCTION guard_stock_count_item_delete();
