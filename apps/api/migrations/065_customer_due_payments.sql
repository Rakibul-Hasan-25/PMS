-- Later collections are separate immutable records: posted sale amounts remain
-- a snapshot of the payment received at checkout.
ALTER TABLE pos_sale_returns ADD COLUMN due_reduction NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK(due_reduction>=0);
CREATE TABLE sale_due_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  payment_method TEXT NOT NULL CHECK(payment_method IN ('CASH','CARD','BANK_TRANSFER','MOBILE_BANKING','CHEQUE','OTHER')),
  amount NUMERIC(20,4) NOT NULL CHECK(amount>0),
  payment_reference VARCHAR(150),
  idempotency_key UUID NOT NULL UNIQUE,
  request_payload JSONB NOT NULL,
  received_by TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY(sale_id,customer_id) REFERENCES sales(id,customer_id) ON DELETE RESTRICT
);
CREATE INDEX sale_due_payments_sale_idx ON sale_due_payments(sale_id,received_at);
CREATE INDEX sale_due_payments_customer_idx ON sale_due_payments(customer_id,received_at);
CREATE FUNCTION prevent_sale_due_payment_mutation() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Recorded due payments are immutable'; END $$;
CREATE TRIGGER sale_due_payments_immutable BEFORE UPDATE OR DELETE ON sale_due_payments FOR EACH ROW EXECUTE FUNCTION prevent_sale_due_payment_mutation();

INSERT INTO permissions(code,module,description) VALUES
  ('sales.due.create','sales','Sell on due to a registered customer'),
  ('sales.due.collect','sales','Collect customer due payments'),
  ('sales.customer.manage','sales','Create and update customers')
ON CONFLICT(code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code IN ('sales.due.create','sales.due.collect','sales.customer.manage')
WHERE r.code IN ('OWNER','MANAGER') ON CONFLICT(role_id,permission_id) DO NOTHING;
