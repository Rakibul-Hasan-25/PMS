
import type { PoolClient } from "pg";
import type {
  PermissionEffect,
  Role,
  Permission,
  UserPermission,
} from "../types/rbac.types.js";

export interface UserRoleAssignmentResult {
    userId: string;
    previousRoleId: string | null;
    previousRoleCode: string | null;
    previousRoleName: string | null;
    newRoleId: string;
    newRoleCode: string;
    newRoleName: string;
  }
  

// =====================================================
// CREATE CUSTOM ROLE
// =====================================================

export async function createRole(
  client: PoolClient,
  data: {
    code: string;
    name: string;
    description: string | null;
  }
): Promise<Role> {
  const result = await client.query<Role>(
    `
      INSERT INTO roles (
        code,
        name,
        description,
        is_system,
        is_owner
      )
      VALUES ($1, $2, $3, FALSE, FALSE)
      RETURNING *
    `,
    [data.code, data.name, data.description]
  );

  return result.rows[0]!;
}


// =====================================================
// UPDATE ROLE DETAILS
// =====================================================

export async function updateRole(
  client: PoolClient,
  roleId: string,
  data: {
    name: string;
    description: string | null;
  }
): Promise<Role | null> {
  const result = await client.query<Role>(
    `
      UPDATE roles
      SET
        name = $2,
        description = $3,
        updated_at = NOW()
      WHERE id = $1
      RETURNING *
    `,
    [roleId, data.name, data.description]
  );

  return result.rows[0] ?? null;
}


// =====================================================
// REPLACE ROLE PERMISSIONS
// =====================================================

export async function replaceRolePermissions(
  client: PoolClient,
  roleId: string,
  permissionCodes: string[]
): Promise<Permission[]> {
  // Remove existing assignments.
  await client.query(
    `
      DELETE FROM role_permissions
      WHERE role_id = $1
    `,
    [roleId]
  );

  // Insert the new assignments.
  if (permissionCodes.length > 0) {
    await client.query(
      `
        INSERT INTO role_permissions (
          role_id,
          permission_id
        )
        SELECT $1, p.id
        FROM permissions p
        WHERE p.code = ANY($2::TEXT[])
      `,
      [roleId, permissionCodes]
    );
  }

  // Return the final permission list.
  const result = await client.query<Permission>(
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
      ORDER BY p.module, p.code
    `,
    [roleId]
  );

  return result.rows;
}


// =====================================================
// CREATE OR UPDATE INDIVIDUAL USER OVERRIDE
// =====================================================

export async function upsertUserPermissionOverride(
  client: PoolClient,
  data: {
    userId: string;
    permissionId: string;
    effect: PermissionEffect;
    assignedBy: string;
  }
): Promise<UserPermission> {
  const result = await client.query<UserPermission>(
    `
      INSERT INTO user_permissions (
        user_id,
        permission_id,
        effect,
        assigned_by
      )
      VALUES ($1, $2, $3, $4)

      ON CONFLICT (user_id, permission_id)
      DO UPDATE SET
        effect = EXCLUDED.effect,
        assigned_by = EXCLUDED.assigned_by,
        updated_at = NOW()

      RETURNING
        user_id,
        permission_id,
        effect,
        assigned_by,
        created_at,
        updated_at
    `,
    [
      data.userId,
      data.permissionId,
      data.effect,
      data.assignedBy,
    ]
  );

  return result.rows[0]!;
}


// =====================================================
// REMOVE INDIVIDUAL USER OVERRIDE
// =====================================================

export async function removeUserPermissionOverride(
  client: PoolClient,
  userId: string,
  permissionId: string
): Promise<boolean> {
  const result = await client.query(
    `
      DELETE FROM user_permissions
      WHERE user_id = $1
        AND permission_id = $2
    `,
    [userId, permissionId]
  );

  return (result.rowCount ?? 0) > 0;
}


// =====================================================
// DELETE UNUSED CUSTOM ROLE
// =====================================================

export async function deleteCustomRole(
  client: PoolClient,
  roleId: string
): Promise<boolean> {
  const result = await client.query(
    `
      DELETE FROM roles r
      WHERE r.id = $1
        AND r.is_system = FALSE
        AND r.is_owner = FALSE
        AND NOT EXISTS (
          SELECT 1
          FROM user_roles ur
          WHERE ur.role_id = r.id
        )
      RETURNING r.id
    `,
    [roleId]
  );

  return (result.rowCount ?? 0) > 0;
}

export async function assignUserRole(
    client: PoolClient,
    input: {
      userId: string;
      roleCode: string;
      assignedBy: string;
    }
  ): Promise<UserRoleAssignmentResult> {
    // Lock the target user to prevent concurrent role changes.
    const targetResult = await client.query(
      `
      SELECT
        u.id,
        r.is_owner AS target_is_owner
      FROM "user" u
      LEFT JOIN user_roles ur ON ur.user_id = u.id
      LEFT JOIN roles r ON r.id = ur.role_id
      WHERE u.id = $1
      FOR UPDATE OF u
      `,
      [input.userId]
    );
  
    const target = targetResult.rows[0];
  
    if (!target) {
      throw new Error("TARGET_USER_NOT_FOUND");
    }
  
    if (target.target_is_owner === true) {
      throw new Error("OWNER_ROLE_PROTECTED");
    }
  
    const roleResult = await client.query(
      `
      SELECT id, code, name, is_owner
      FROM roles
      WHERE code = $1
      FOR UPDATE
      `,
      [input.roleCode.toUpperCase()]
    );
  
    const newRole = roleResult.rows[0];
  
    if (!newRole) {
      throw new Error("ROLE_NOT_FOUND");
    }
  
    if (newRole.is_owner) {
      throw new Error("OWNER_ROLE_ASSIGNMENT_NOT_ALLOWED");
    }
  
    const previousResult = await client.query(
      `
      SELECT
        r.id,
        r.code,
        r.name
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = $1
      `,
      [input.userId]
    );
  
    const previousRole = previousResult.rows[0] ?? null;
  
    await client.query(
      `
      INSERT INTO user_roles (
        user_id,
        role_id,
        assigned_by,
        assigned_at
      )
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (user_id)
      DO UPDATE SET
        role_id = EXCLUDED.role_id,
        assigned_by = EXCLUDED.assigned_by,
        assigned_at = NOW()
      `,
      [input.userId, newRole.id, input.assignedBy]
    );
  
    return {
      userId: input.userId,
      previousRoleId: previousRole?.id ?? null,
      previousRoleCode: previousRole?.code ?? null,
      previousRoleName: previousRole?.name ?? null,
      newRoleId: newRole.id,
      newRoleCode: newRole.code,
      newRoleName: newRole.name,
    };
  }