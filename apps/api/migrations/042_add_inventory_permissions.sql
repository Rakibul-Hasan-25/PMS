-- Inventory permission catalogue. Owner access is also granted by the
-- authorization service; the role mappings provide explicit defaults.
INSERT INTO permissions (code, module, description)
VALUES
    ('inventory.view', 'inventory', 'View stock balances, batches and movement history'),
    ('inventory.location.manage', 'inventory', 'Manage inventory locations'),
    ('inventory.opening-stock.create', 'inventory', 'Record opening stock'),
    ('inventory.adjustment.manage', 'inventory', 'Create and submit stock adjustments'),
    ('inventory.adjustment.approve', 'inventory', 'Approve and post stock adjustments'),
    ('inventory.transfer.manage', 'inventory', 'Create and dispatch stock transfers'),
    ('inventory.transfer.approve', 'inventory', 'Approve and complete stock transfers'),
    ('inventory.count.manage', 'inventory', 'Create and submit stock counts'),
    ('inventory.count.approve', 'inventory', 'Approve and post stock counts')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code IN ('OWNER', 'MANAGER')
  AND p.module = 'inventory'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code IN (
    'inventory.view',
    'inventory.adjustment.manage',
    'inventory.transfer.manage',
    'inventory.count.manage'
)
WHERE r.code = 'PHARMACIST'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = 'inventory.view'
WHERE r.code = 'STAFF'
ON CONFLICT (role_id, permission_id) DO NOTHING;
