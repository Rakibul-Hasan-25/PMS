INSERT INTO permissions(code,module,description) VALUES ('sales.report.view','sales','View detailed sales and profit reports') ON CONFLICT(code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code='sales.report.view' WHERE r.code IN ('OWNER','MANAGER') ON CONFLICT(role_id,permission_id) DO NOTHING;
