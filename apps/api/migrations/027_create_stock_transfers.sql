
-- =========================================================
-- 027: Stock transfers
-- =========================================================

CREATE TABLE stock_transfers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    transfer_number VARCHAR(50) NOT NULL UNIQUE,

    source_location_id UUID NOT NULL
        REFERENCES inventory_locations(id) ON DELETE RESTRICT,

    destination_location_id UUID NOT NULL
        REFERENCES inventory_locations(id) ON DELETE RESTRICT,

    status TEXT NOT NULL DEFAULT 'DRAFT'
        CHECK (
            status IN (
                'DRAFT',
                'PENDING_APPROVAL',
                'APPROVED',
                'REJECTED',
                'IN_TRANSIT',
                'COMPLETED',
                'CANCELLED'
            )
        ),

    reason TEXT,
    notes TEXT,

    requested_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    requested_at TIMESTAMPTZ,

    approved_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    approved_at TIMESTAMPTZ,

    rejected_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    rejected_at TIMESTAMPTZ,

    rejection_reason TEXT,

    dispatched_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    dispatched_at TIMESTAMPTZ,

    completed_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    completed_at TIMESTAMPTZ,

    cancelled_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    cancelled_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_transfers_different_locations_check
        CHECK (source_location_id <> destination_location_id),

    CONSTRAINT stock_transfers_request_check
        CHECK (
            status NOT IN (
                'PENDING_APPROVAL',
                'APPROVED',
                'REJECTED',
                'IN_TRANSIT',
                'COMPLETED'
            )
            OR (
                requested_at IS NOT NULL
                AND requested_by IS NOT NULL
            )
        ),

    CONSTRAINT stock_transfers_approval_check
        CHECK (
            status NOT IN (
                'APPROVED',
                'IN_TRANSIT',
                'COMPLETED'
            )
            OR (
                approved_at IS NOT NULL
                AND approved_by IS NOT NULL
            )
        ),

    CONSTRAINT stock_transfers_rejection_check
        CHECK (
            status <> 'REJECTED'
            OR (
                rejected_at IS NOT NULL
                AND rejected_by IS NOT NULL
                AND NULLIF(BTRIM(rejection_reason), '') IS NOT NULL
            )
        ),

    CONSTRAINT stock_transfers_dispatch_check
        CHECK (
            status NOT IN ('IN_TRANSIT', 'COMPLETED')
            OR (
                dispatched_at IS NOT NULL
                AND dispatched_by IS NOT NULL
            )
        ),

    CONSTRAINT stock_transfers_completion_check
        CHECK (
            status <> 'COMPLETED'
            OR (
                completed_at IS NOT NULL
                AND completed_by IS NOT NULL
            )
        ),

    CONSTRAINT stock_transfers_cancellation_check
        CHECK (
            status <> 'CANCELLED'
            OR (
                cancelled_at IS NOT NULL
                AND cancelled_by IS NOT NULL
            )
        )
);

CREATE INDEX stock_transfers_status_idx
ON stock_transfers (status, created_at DESC);

CREATE INDEX stock_transfers_source_idx
ON stock_transfers (source_location_id, created_at DESC);

CREATE INDEX stock_transfers_destination_idx
ON stock_transfers (destination_location_id, created_at DESC);


-- Validate workflow transitions.
CREATE OR REPLACE FUNCTION validate_stock_transfer_status()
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
       AND NEW.status IN ('IN_TRANSIT', 'COMPLETED', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'IN_TRANSIT'
       AND NEW.status IN ('COMPLETED', 'CANCELLED') THEN
        RETURN NEW;
    END IF;

    RAISE EXCEPTION
        'Invalid stock transfer status transition: % -> %',
        OLD.status,
        NEW.status;
END;
$$;

CREATE TRIGGER stock_transfers_status_trigger
BEFORE UPDATE OF status
ON stock_transfers
FOR EACH ROW
EXECUTE FUNCTION validate_stock_transfer_status();


-- Protect completed transfer headers.
CREATE OR REPLACE FUNCTION protect_completed_stock_transfer()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.status = 'COMPLETED' THEN
            RAISE EXCEPTION
                'Completed stock transfers cannot be deleted';
        END IF;

        RETURN OLD;
    END IF;

    IF OLD.status = 'COMPLETED'
       AND NEW IS DISTINCT FROM OLD THEN
        RAISE EXCEPTION
            'Completed stock transfers are immutable';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER stock_transfers_immutable_trigger
BEFORE UPDATE OR DELETE
ON stock_transfers
FOR EACH ROW
EXECUTE FUNCTION protect_completed_stock_transfer();
