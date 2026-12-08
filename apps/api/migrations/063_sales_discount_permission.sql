INSERT INTO permissions(code,module,description) VALUES
  ('sales.discount','sales','Apply a discount to a sale')
ON CONFLICT(code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code='sales.discount'
WHERE r.code IN ('OWNER','MANAGER')
ON CONFLICT(role_id,permission_id) DO NOTHING;
