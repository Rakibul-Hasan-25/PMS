-- A single configured location supplies stock for the shop's POS.
CREATE TABLE pos_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  selling_location_id UUID REFERENCES inventory_locations(id) ON DELETE RESTRICT,
  updated_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO pos_settings(singleton) VALUES (TRUE);

CREATE TABLE pos_checkout_commands (
  idempotency_key UUID PRIMARY KEY,
  request_payload JSONB NOT NULL,
  created_by TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  sale_id UUID NOT NULL UNIQUE REFERENCES sales(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO permissions(code,module,description) VALUES
  ('sales.view','sales','View sales and POS products'),
  ('sales.checkout','sales','Complete sales'),
  ('sales.settings.manage','sales','Configure the POS selling location')
ON CONFLICT(code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.code IN ('OWNER','MANAGER') AND p.code IN ('sales.view','sales.checkout','sales.settings.manage')
ON CONFLICT(role_id,permission_id) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code IN ('sales.view','sales.checkout')
WHERE r.code IN ('PHARMACIST','STAFF')
ON CONFLICT(role_id,permission_id) DO NOTHING;
