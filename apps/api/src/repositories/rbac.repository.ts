
import { pool } from "../config/database.js";
import type {
  Permission,
  Role,
  UserPermission,
  UserRole,
} from "../types/rbac.types.js";

// =====================================================
// ROLE QUERIES
// =====================================================

export async function findRoleById(
  roleId: string
): Promise<Role | null> {
  const result = await pool.query<Role>(
    `
      SELECT
        id,
        code,
        name,
        description,
        is_system,
        is_owner,
        created_at,
        updated_at
      FROM roles
      WHERE id = $1
    `,
    [roleId]
  );

  return result.rows[0] ?? null;
}

export async function findRoleByCode(
  code: string
): Promise<Role | null> {
  const result = await pool.query<Role>(
    `
      SELECT
        id,
        code,
        name,
        description,
        is_system,
        is_owner,
        created_at,
        updated_at
      FROM roles
      WHERE code = $1
    `,
    [code]
  );

  return result.rows[0] ?? null;
}

export async function findUserRole(
  userId: string
): Promise<UserRole | null> {
  const result = await pool.query<UserRole>(
    `
      SELECT
        user_id,
        role_id,
        assigned_by,
        assigned_at
      FROM user_roles
      WHERE user_id = $1
    `,
    [userId]
  );

  return result.rows[0] ?? null;
}

export async function findUserRoleWithDetails(
  userId: string
): Promise<(UserRole & { role: Role }) | null> {
  const result = await pool.query<UserRole & {
    code: string;
    name: string;
    description: string | null;
    is_system: boolean;
    is_owner: boolean;
    role_created_at: Date;
    role_updated_at: Date;
  }>(
    `
      SELECT
        ur.user_id,
        ur.role_id,
        ur.assigned_by,
        ur.assigned_at,

        r.code,
        r.name,
        r.description,
        r.is_system,
        r.is_owner,
        r.created_at AS role_created_at,
        r.updated_at AS role_updated_at

      FROM user_roles ur
      INNER JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = $1
      LIMIT 1
    `,
    [userId]
  );

  const row = result.rows[0];

  if (!row) {
    return null;
  }

  return {
    user_id: row.user_id,
    role_id: row.role_id,
    assigned_by: row.assigned_by,
    assigned_at: row.assigned_at,
    role: {
      id: row.role_id,
      code: row.code,
      name: row.name,
      description: row.description,
      is_system: row.is_system,
      is_owner: row.is_owner,
      created_at: row.role_created_at,
      updated_at: row.role_updated_at,
    },
  };
}

export async function listRoles(): Promise<Role[]> {
  const result = await pool.query<Role>(
    `
      SELECT
        id,
        code,
        name,
        description,
        is_system,
        is_owner,
        created_at,
        updated_at
      FROM roles
      ORDER BY is_owner DESC, name ASC
    `
  );

  return result.rows;
}


// =====================================================
// PERMISSION QUERIES
// =====================================================

export async function findPermissionByCode(
  code: string
): Promise<Permission | null> {
  const result = await pool.query<Permission>(
    `
      SELECT
        id,
        code,
        module,
        description,
        created_at
      FROM permissions
      WHERE code = $1
    `,
    [code]
  );

  return result.rows[0] ?? null;
}

export async function listPermissions(): Promise<Permission[]> {
  const result = await pool.query<Permission>(
    `
      SELECT
        id,
        code,
        module,
        description,
        created_at
      FROM permissions
      ORDER BY module ASC, code ASC
    `
  );

  return result.rows;
}


// =====================================================
// ROLE PERMISSION QUERIES
// =====================================================

export async function roleHasPermission(
  roleId: string,
  permissionCode: string
): Promise<boolean> {
  const result = await pool.query(
    `
      SELECT 1
      FROM role_permissions rp
      INNER JOIN permissions p
        ON p.id = rp.permission_id
      WHERE rp.role_id = $1
        AND p.code = $2
      LIMIT 1
    `,
    [roleId, permissionCode]
  );

  return result.rowCount !== null && result.rowCount > 0;
}

export async function listRolePermissions(
  roleId: string
): Promise<Permission[]> {
  const result = await pool.query<Permission>(
    `
      SELECT
        p.id,
        p.code,
        p.module,
        p.description,
        p.created_at
      FROM role_permissions rp
      INNER JOIN permissions p
        ON p.id = rp.permission_id
      WHERE rp.role_id = $1
      ORDER BY p.module ASC, p.code ASC
    `,
    [roleId]
  );

  return result.rows;
}


// =====================================================
// INDIVIDUAL USER PERMISSION OVERRIDES
// =====================================================

export async function findUserPermissionOverride(
  userId: string,
  permissionCode: string
): Promise<UserPermission | null> {
  const result = await pool.query<UserPermission>(
    `
      SELECT
        up.user_id,
        up.permission_id,
        up.effect,
        up.assigned_by,
        up.created_at,
        up.updated_at

      FROM user_permissions up

      INNER JOIN permissions p
        ON p.id = up.permission_id

      WHERE up.user_id = $1
        AND p.code = $2

      LIMIT 1
    `,
    [userId, permissionCode]
  );

  return result.rows[0] ?? null;
}

export async function listUserPermissionOverrides(
  userId: string
): Promise<Array<UserPermission & {
  permission_code: string;
  module: string;
  description: string | null;
}>> {
  const result = await pool.query<UserPermission & {
    permission_code: string;
    module: string;
    description: string | null;
  }>(
    `
      SELECT
        up.user_id,
        up.permission_id,
        up.effect,
        up.assigned_by,
        up.created_at,
        up.updated_at,

        p.code AS permission_code,
        p.module,
        p.description

      FROM user_permissions up

      INNER JOIN permissions p
        ON p.id = up.permission_id

      WHERE up.user_id = $1

      ORDER BY p.module ASC, p.code ASC
    `,
    [userId]
  );

  return result.rows;
}
