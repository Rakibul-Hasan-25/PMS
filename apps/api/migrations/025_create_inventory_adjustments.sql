
-- =========================================================
-- 025: Inventory adjustments
-- Workflow for requesting and approving stock corrections.
-- Stock changes occur only when the adjustment is POSTED.
-- =========================================================

CREATE TABLE inventory_adjustments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    adjustment_number VARCHAR(50) NOT NULL UNIQUE,

    adjustment_reason TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (
            status IN (
                'DRAFT',
                'PENDING_APPROVAL',
                'APPROVED',
                'REJECTED',
                'POSTED',
                'CANCELLED'
            )
        ),

    notes TEXT,

    created_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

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

    CONSTRAINT inventory_adjustments_reason_check
        CHECK (LENGTH(BTRIM(adjustment_reason)) > 0),

    CONSTRAINT inventory_adjustments_submission_check
        CHECK (
            status NOT IN (
                'PENDING_APPROVAL',
                'APPROVED',
                'REJECTED',
                'POSTED'
            )
            OR (
                submitted_at IS NOT NULL
                AND submitted_by IS NOT NULL
            )
        ),

    CONSTRAINT inventory_adjustments_approval_check
        CHECK (
            status NOT IN ('APPROVED', 'POSTED')
            OR (
                approved_at IS NOT NULL
                AND approved_by IS NOT NULL
            )
        ),

    CONSTRAINT inventory_adjustments_rejection_check
        CHECK (
            status <> 'REJECTED'
            OR (
                rejected_at IS NOT NULL
                AND rejected_by IS NOT NULL
                AND NULLIF(BTRIM(rejection_reason), '') IS NOT NULL
            )
        ),

    CONSTRAINT inventory_adjustments_posted_check
        CHECK (
            status <> 'POSTED'
            OR (
                posted_at IS NOT NULL
                AND posted_by IS NOT NULL
            )
        ),

    CONSTRAINT inventory_adjustments_cancelled_check
        CHECK (
            status <> 'CANCELLED'
            OR (
                cancelled_at IS NOT NULL
                AND cancelled_by IS NOT NULL
            )
        )
);

CREATE INDEX inventory_adjustments_status_idx
ON inventory_adjustments (status, created_at DESC);

CREATE INDEX inventory_adjustments_created_by_idx
ON inventory_adjustments (created_by, created_at DESC);

CREATE INDEX inventory_adjustments_created_at_idx
ON inventory_adjustments (created_at DESC);


-- Only valid workflow transitions are allowed.
CREATE OR REPLACE FUNCTION validate_inventory_adjustment_status()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.status = OLD.status THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'DRAFT'
       AND NEW.status IN ('PENDING_APPROVAL', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'PENDING_APPROVAL'
       AND NEW.status IN ('APPROVED', 'REJECTED', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'APPROVED'
       AND NEW.status IN ('POSTED', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION
        'Invalid inventory adjustment status transition: % -> %',
        OLD.status,
        NEW.status;
END;
$$;

CREATE TRIGGER inventory_adjustments_status_trigger
BEFORE UPDATE OF status
ON inventory_adjustments
FOR EACH ROW
EXECUTE FUNCTION validate_inventory_adjustment_status();


-- Once posted, the adjustment header cannot be edited or deleted.
CREATE OR REPLACE FUNCTION protect_posted_inventory_adjustment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'POSTED' THEN
            RAISE EXCEPTION
                'Posted inventory adjustments cannot be deleted';
        END IF;

        RETURN OLD;
    END IF;

    IF OLD.status = 'POSTED' THEN
        IF NEW IS DISTINCT FROM OLD THEN
            RAISE EXCEPTION
                'Posted inventory adjustments are immutable';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_adjustments_immutable_trigger
BEFORE UPDATE OR DELETE
ON inventory_adjustments
FOR EACH ROW
EXECUTE FUNCTION protect_posted_inventory_adjustment();
