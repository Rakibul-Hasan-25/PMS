-- Records the exact request and resulting movement for safe retries. A row is
-- committed only when its stock movement, serials and audit record all succeed.
CREATE TABLE inventory_opening_stock_commands (
    idempotency_key UUID PRIMARY KEY,
    request_payload JSONB NOT NULL,
    movement_id UUID NOT NULL UNIQUE REFERENCES stock_movements(id) ON DELETE RESTRICT,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
