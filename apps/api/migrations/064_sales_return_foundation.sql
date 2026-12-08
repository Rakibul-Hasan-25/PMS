-- Track returns against the actual sale allocations, rather than assuming that
-- each sale line came from only one batch. Store the line's original net value
-- so repeated partial returns share the invoice discount consistently.
CREATE TABLE pos_sale_returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_number TEXT NOT NULL UNIQUE,
  sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE RESTRICT,
  idempotency_key UUID NOT NULL UNIQUE,
  request_payload JSONB NOT NULL,
  settlement_method TEXT NOT NULL CHECK (settlement_method IN ('CASH_REFUND','NO_REFUND')),
  refund_amount NUMERIC(20,4) NOT NULL CHECK (refund_amount>=0),
  reason TEXT NOT NULL CHECK (length(btrim(reason))>0),
  created_by TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX pos_sale_returns_sale_idx ON pos_sale_returns(sale_id,created_at);

CREATE TABLE pos_sale_return_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_id UUID NOT NULL REFERENCES pos_sale_returns(id) ON DELETE RESTRICT,
  sale_item_id UUID NOT NULL REFERENCES sale_items(id) ON DELETE RESTRICT,
  quantity NUMERIC(20,8) NOT NULL CHECK(quantity>0),
  base_quantity NUMERIC(20,8) NOT NULL CHECK(base_quantity>0),
  refund_amount NUMERIC(20,4) NOT NULL CHECK(refund_amount>=0),
  disposition TEXT NOT NULL CHECK(disposition IN ('RESTOCK','DAMAGED'))
);
CREATE INDEX pos_sale_return_lines_sale_item_idx ON pos_sale_return_lines(sale_item_id);

CREATE TABLE pos_sale_return_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  return_line_id UUID NOT NULL REFERENCES pos_sale_return_lines(id) ON DELETE RESTRICT,
  sale_allocation_id UUID NOT NULL REFERENCES sale_item_allocations(id) ON DELETE RESTRICT,
  base_quantity NUMERIC(20,8) NOT NULL CHECK(base_quantity>0),
  stock_movement_id UUID UNIQUE REFERENCES stock_movements(id) ON DELETE RESTRICT
);
CREATE INDEX pos_sale_return_allocations_original_idx ON pos_sale_return_allocations(sale_allocation_id);

-- A serial may be sold again after a legitimate return, but each sale and
-- each return line still records precisely which serial it concerns.
ALTER TABLE sale_item_serials DROP CONSTRAINT sale_item_serials_inventory_serial_unique;
CREATE UNIQUE INDEX sale_item_serials_item_serial_unique ON sale_item_serials(sale_item_id,inventory_serial_id);

INSERT INTO permissions(code,module,description) VALUES ('sales.return','sales','Post returns and cash refunds') ON CONFLICT(code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code='sales.return' WHERE r.code IN ('OWNER','MANAGER') ON CONFLICT(role_id,permission_id) DO NOTHING;
