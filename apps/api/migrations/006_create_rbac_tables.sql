
BEGIN;

-- =====================================================
-- 1. ROLES
-- =====================================================

CREATE TABLE roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,

    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    is_owner BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT roles_owner_code_check
        CHECK (
            (is_owner = TRUE AND code = 'OWNER')
            OR is_owner = FALSE
        )
);

CREATE UNIQUE INDEX idx_roles_name_lower
ON roles (LOWER(name));


-- =====================================================
-- 2. PERMISSIONS
-- =====================================================

CREATE TABLE permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,
    module TEXT NOT NULL,
    description TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- =====================================================
-- 3. USER ROLES
-- One primary role per Better Auth user
-- =====================================================

CREATE TABLE user_roles (
    user_id TEXT PRIMARY KEY
        REFERENCES "user"(id) ON DELETE CASCADE,

    role_id UUID NOT NULL
        REFERENCES roles(id) ON DELETE RESTRICT,

    assigned_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_roles_role_id
ON user_roles(role_id);


-- =====================================================
-- 4. ROLE PERMISSIONS
-- Default permissions for each role
-- =====================================================

CREATE TABLE role_permissions (
    role_id UUID NOT NULL
        REFERENCES roles(id) ON DELETE CASCADE,

    permission_id UUID NOT NULL
        REFERENCES permissions(id) ON DELETE CASCADE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX idx_role_permissions_permission_id
ON role_permissions(permission_id);


-- =====================================================
-- 5. INDIVIDUAL USER PERMISSION OVERRIDES
-- ALLOW or DENY takes precedence over role defaults
-- =====================================================

CREATE TABLE user_permissions (
    user_id TEXT NOT NULL
        REFERENCES "user"(id) ON DELETE CASCADE,

    permission_id UUID NOT NULL
        REFERENCES permissions(id) ON DELETE CASCADE,

    effect TEXT NOT NULL
        CHECK (effect IN ('ALLOW', 'DENY')),

    assigned_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (user_id, permission_id)
);

CREATE INDEX idx_user_permissions_permission_id
ON user_permissions(permission_id);


-- =====================================================
-- 6. SEED SYSTEM ROLES
-- =====================================================

INSERT INTO roles (code, name, description, is_system, is_owner)
VALUES
(
    'OWNER',
    'Owner',
    'Full control of the pharmacy management system.',
    TRUE,
    TRUE
),
(
    'MANAGER',
    'Manager',
    'Manages medicines and pharmacy operations.',
    TRUE,
    FALSE
),
(
    'PHARMACIST',
    'Pharmacist',
    'Handles medicine-related professional operations.',
    TRUE,
    FALSE
),
(
    'STAFF',
    'Staff',
    'Basic pharmacy system access.',
    TRUE,
    FALSE
);


-- =====================================================
-- 7. SEED PERMISSION CATALOGUE
-- =====================================================

INSERT INTO permissions (code, module, description)
VALUES

-- Medicine
('medicine.view', 'medicine', 'View medicines'),
('medicine.create', 'medicine', 'Register medicines'),
('medicine.update', 'medicine', 'Update medicines'),
('medicine.delete', 'medicine', 'Soft-delete medicines'),
('medicine.restore', 'medicine', 'Restore deleted medicines'),
('medicine.activate', 'medicine', 'Activate medicines'),
('medicine.deactivate', 'medicine', 'Deactivate medicines'),
('medicine.history.view', 'medicine', 'View medicine audit history'),

-- Medicine master lists
('medicine.master.view', 'medicine_master', 'View master lists'),
('medicine.master.create', 'medicine_master', 'Create master values'),
('medicine.master.update', 'medicine_master', 'Update master values'),
('medicine.master.activate', 'medicine_master', 'Activate master values'),
('medicine.master.deactivate', 'medicine_master', 'Deactivate master values'),
('medicine.master.delete', 'medicine_master', 'Soft-delete master values'),
('medicine.master.restore', 'medicine_master', 'Restore master values'),

-- User management
('user.view', 'user', 'View users'),
('user.create', 'user', 'Create users'),
('user.update', 'user', 'Update users'),
('user.suspend', 'user', 'Suspend users'),
('user.reactivate', 'user', 'Reactivate users'),
('user.assign_role', 'user', 'Assign user roles'),
('user.reset_password', 'user', 'Reset user passwords'),
('user.permission.manage', 'user', 'Manage individual user permissions'),

-- Role management
('role.view', 'role', 'View roles'),
('role.create', 'role', 'Create custom roles'),
('role.update', 'role', 'Update role names and descriptions'),
('role.permissions.manage', 'role', 'Manage role permission assignments'),

-- Permission catalogue
('permission.view', 'permission', 'View available system permissions');


-- =====================================================
-- 8. SEED DEFAULT ROLE PERMISSIONS
-- These are starting defaults, not permanent restrictions.
-- The Owner can change them through the application.
-- =====================================================

-- Owner: all permissions are seeded.
-- Backend authorization will also enforce Owner full control.

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'OWNER';


-- Manager
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
    ON p.code IN (
        'medicine.view',
        'medicine.create',
        'medicine.update',
        'medicine.activate',
        'medicine.deactivate',
        'medicine.history.view',

        'medicine.master.view',
        'medicine.master.create',
        'medicine.master.update',
        'medicine.master.activate',
        'medicine.master.deactivate'
    )
WHERE r.code = 'MANAGER';


-- Pharmacist
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
    ON p.code IN (
        'medicine.view',
        'medicine.create',
        'medicine.update',
        'medicine.history.view',
        'medicine.master.view'
    )
WHERE r.code = 'PHARMACIST';


-- Staff
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
    ON p.code IN (
        'medicine.view',
        'medicine.master.view'
    )
WHERE r.code = 'STAFF';


COMMIT;
