-- Immutable audit trail for individually reconciled serial numbers.
CREATE TABLE inventory_serial_reconciliations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key UUID NOT NULL UNIQUE,
  inventory_serial_id UUID NOT NULL REFERENCES inventory_serials(id) ON DELETE RESTRICT,
  product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  location_id UUID NOT NULL REFERENCES inventory_locations(id) ON DELETE RESTRICT,
  action TEXT NOT NULL CHECK (action IN ('MARK_LOST','MARK_DAMAGED','RESTORE')),
  previous_status TEXT NOT NULL,
  resulting_status TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (LENGTH(BTRIM(reason)) > 0),
  notes TEXT,
  performed_by TEXT REFERENCES "user"(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (inventory_serial_id, product_variant_id) REFERENCES inventory_serials(id, product_variant_id) ON DELETE RESTRICT
);
CREATE INDEX inventory_serial_reconciliations_serial_idx ON inventory_serial_reconciliations (inventory_serial_id, created_at DESC);

CREATE FUNCTION prevent_serial_reconciliation_mutation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Serial reconciliations are immutable';
END;
$$;
CREATE TRIGGER inventory_serial_reconciliations_immutable BEFORE UPDATE OR DELETE ON inventory_serial_reconciliations FOR EACH ROW EXECUTE FUNCTION prevent_serial_reconciliation_mutation();
CREATE TRIGGER inventory_serial_reconciliations_no_truncate BEFORE TRUNCATE ON inventory_serial_reconciliations FOR EACH STATEMENT EXECUTE FUNCTION prevent_serial_reconciliation_mutation();
