CREATE TABLE sale_due_payment_reversals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL UNIQUE REFERENCES sale_due_payments(id) ON DELETE RESTRICT,
  reason TEXT NOT NULL CHECK(length(btrim(reason))>0),
  idempotency_key UUID NOT NULL UNIQUE,
  request_payload JSONB NOT NULL,
  created_by TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE FUNCTION prevent_due_payment_reversal_mutation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Payment corrections are immutable'; END $$;
CREATE TRIGGER due_payment_reversal_immutable BEFORE UPDATE OR DELETE ON sale_due_payment_reversals FOR EACH ROW EXECUTE FUNCTION prevent_due_payment_reversal_mutation();
INSERT INTO permissions(code,module,description) VALUES ('sales.due.correct','sales','Reverse an incorrectly recorded due payment') ON CONFLICT(code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code='sales.due.correct' WHERE r.code IN ('OWNER','MANAGER') ON CONFLICT(role_id,permission_id) DO NOTHING;
INSERT INTO permissions(code,module,description) VALUES ('sales.customer.archive','sales','Archive and restore customers') ON CONFLICT(code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code='sales.customer.archive' WHERE r.code IN ('OWNER','MANAGER') ON CONFLICT(role_id,permission_id) DO NOTHING;
