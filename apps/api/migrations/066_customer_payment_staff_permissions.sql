-- Allow frontline staff to register customers and record collections.
-- Credit sales remain controlled by the separate sales.due.create permission.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN ('sales.customer.manage', 'sales.due.collect')
WHERE r.code IN ('PHARMACIST', 'STAFF', 'CASHIER')
ON CONFLICT (role_id, permission_id) DO NOTHING;
