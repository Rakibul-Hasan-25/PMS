
import {
  createRole,
  deleteCustomRole,
  removeUserPermissionOverride,
  replaceRolePermissions,
  updateRole,
  upsertUserPermissionOverride,
} from "../repositories/rbac-write.repository.js";

import { insertAuditLog } from "../repositories/audit-write.repository.js";
import { withTransaction } from "../utils/with-transaction.js";

import type {
  PermissionEffect,
  Role,
  Permission,
  UserPermission,
} from "../types/rbac.types.js";

// =====================================================
// SERVICE ERROR
// =====================================================

export class RbacManagementError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400
  ) {
    super(message);
    this.name = "RbacManagementError";
  }
}

// =====================================================
// INPUT HELPERS
// =====================================================

function normalizeText(value: string): string {
  return value.trim();
}

function generateRoleCode(name: string): string {
  const code = normalizeText(name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!code) {
    throw new RbacManagementError(
      "A valid role name is required."
    );
  }

  return code;
}

function validateRoleName(name: string): string {
  const normalized = normalizeText(name);

  if (normalized.length < 2 || normalized.length > 80) {
    throw new RbacManagementError(
      "Role name must contain between 2 and 80 characters."
    );
  }

  return normalized;
}

function validateDescription(
  description: string | null
): string | null {
  if (description === null) {
    return null;
  }

  const normalized = normalizeText(description);

  if (normalized.length > 500) {
    throw new RbacManagementError(
      "Role description cannot exceed 500 characters."
    );
  }

  return normalized || null;
}

function validatePermissionCodes(
  codes: string[]
): string[] {
  if (!Array.isArray(codes)) {
    throw new RbacManagementError(
      "Permission codes must be an array."
    );
  }

  const normalized = codes.map((code) => {
    if (typeof code !== "string" || !code.trim()) {
      throw new RbacManagementError(
        "Every permission code must be a non-empty string."
      );
    }

    return code.trim();
  });

  return [...new Set(normalized)];
}

function validatePermissionEffect(
  effect: string
): PermissionEffect {
  if (effect !== "ALLOW" && effect !== "DENY") {
    throw new RbacManagementError(
      "Permission effect must be ALLOW or DENY."
    );
  }

  return effect;
}

// =====================================================
// CREATE CUSTOM ROLE
// =====================================================

export async function createCustomRole(
  data: {
    name: string;
    description?: string | null;
    performedBy: string;
  }
): Promise<Role> {
  const name = validateRoleName(data.name);

  const description = validateDescription(
    data.description ?? null
  );

  const code = generateRoleCode(name);

  return withTransaction(async (client) => {
    const existing = await client.query(
      `
      SELECT id
      FROM roles
      WHERE code = $1
         OR LOWER(name) = LOWER($2)
      LIMIT 1
      FOR UPDATE
      `,
      [code, name]
    );

    if (existing.rowCount) {
      throw new RbacManagementError(
        "A role with this name already exists.",
        409
      );
    }

    const created = await createRole(client, {
      code,
      name,
      description,
    });

    await insertAuditLog(client, {
      tableName: "roles",
      recordId: created.id,
      action: "CREATE",
      oldValues: null,
      newValues: {
        code: created.code,
        name: created.name,
        description: created.description,
      },
      performedBy: data.performedBy,
      performedRole: "OWNER",
      permissionUsed: "role.create",
    });

    return created;
  });
}

// =====================================================
// UPDATE ROLE DETAILS
// =====================================================

export async function updateRoleDetails(
  roleId: string,
  data: {
    name: string;
    description?: string | null;
  },
  performedBy: string
): Promise<Role> {
  const name = validateRoleName(data.name);

  const description = validateDescription(
    data.description ?? null
  );

  return withTransaction(async (client) => {
    const roleResult = await client.query<{
      id: string;
      code: string;
      name: string;
      description: string | null;
    }>(
      `
      SELECT id, code, name, description
      FROM roles
      WHERE id = $1
      FOR UPDATE
      `,
      [roleId]
    );

    const previous = roleResult.rows[0];

    if (!previous) {
      throw new RbacManagementError(
        "Role not found.",
        404
      );
    }

    const duplicate = await client.query(
      `
      SELECT id
      FROM roles
      WHERE LOWER(name) = LOWER($1)
        AND id <> $2
      LIMIT 1
      `,
      [name, roleId]
    );

    if (duplicate.rowCount) {
      throw new RbacManagementError(
        "Another role already uses this name.",
        409
      );
    }

    const updated = await updateRole(
      client,
      roleId,
      {
        name,
        description,
      }
    );

    if (!updated) {
      throw new RbacManagementError(
        "Failed to update role.",
        500
      );
    }

    await insertAuditLog(client, {
      tableName: "roles",
      recordId: roleId,
      action: "UPDATE",
      oldValues: {
        code: previous.code,
        name: previous.name,
        description: previous.description,
      },
      newValues: {
        code: updated.code,
        name: updated.name,
        description: updated.description,
      },
      performedBy,
      performedRole: "OWNER",
      permissionUsed: "role.update",
    });

    return updated;
  });
}

// =====================================================
// REPLACE ROLE PERMISSIONS
// =====================================================

export async function updateRolePermissions(
  roleId: string,
  permissionCodes: string[],
  performedBy: string
): Promise<Permission[]> {
  const codes = validatePermissionCodes(permissionCodes);

  return withTransaction(async (client) => {
    const roleResult = await client.query<{
      id: string;
      is_owner: boolean;
    }>(
      `
      SELECT id, is_owner
      FROM roles
      WHERE id = $1
      FOR UPDATE
      `,
      [roleId]
    );

    const role = roleResult.rows[0];

    if (!role) {
      throw new RbacManagementError(
        "Role not found.",
        404
      );
    }

    // Owner's full-control invariant.
    if (role.is_owner) {
      throw new RbacManagementError(
        "The Owner role's full-control permissions cannot be modified.",
        403
      );
    }

    // Verify every submitted permission exists.
    if (codes.length > 0) {
      const permissionResult = await client.query<{
        code: string;
      }>(
        `
        SELECT code
        FROM permissions
        WHERE code = ANY($1::TEXT[])
        `,
        [codes]
      );

      const foundCodes = new Set(
        permissionResult.rows.map(
          (permission) => permission.code
        )
      );

      const unknownCodes = codes.filter(
        (code) => !foundCodes.has(code)
      );

      if (unknownCodes.length > 0) {
        throw new RbacManagementError(
          `Unknown permissions: ${unknownCodes.join(", ")}`
        );
      }
    }

    // Capture previous permissions before replacing them.
    const previousResult = await client.query<{
      code: string;
    }>(
      `
      SELECT p.code
      FROM role_permissions rp
      JOIN permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = $1
      ORDER BY p.code
      `,
      [roleId]
    );

    const previousCodes = previousResult.rows.map(
      (permission) => permission.code
    );

    const updated = await replaceRolePermissions(
      client,
      roleId,
      codes
    );

    await insertAuditLog(client, {
      tableName: "role_permissions",
      recordId: roleId,
      action: "UPDATE",
      oldValues: {
        role_id: roleId,
        permissions: previousCodes,
      },
      newValues: {
        role_id: roleId,
        permissions: codes,
      },
      performedBy,
      performedRole: "OWNER",
      permissionUsed: "role.permissions.manage",
    });

    return updated;
  });
}

// =====================================================
// GRANT OR CHANGE USER PERMISSION OVERRIDE
// =====================================================

export async function setUserPermissionOverride(
  data: {
    userId: string;
    permissionCode: string;
    effect: PermissionEffect;
    assignedBy: string;
  }
): Promise<UserPermission> {
  const effect = validatePermissionEffect(data.effect);

  return withTransaction(async (client) => {
    // Lock and verify the target user.
    const userResult = await client.query<{
      id: string;
      is_owner: boolean | null;
    }>(
      `
      SELECT
        u.id,
        r.is_owner
      FROM "user" u
      LEFT JOIN user_roles ur ON ur.user_id = u.id
      LEFT JOIN roles r ON r.id = ur.role_id
      WHERE u.id = $1
      FOR UPDATE OF u
      `,
      [data.userId]
    );

    const targetUser = userResult.rows[0];

    if (!targetUser) {
      throw new RbacManagementError(
        "Target user not found.",
        404
      );
    }

    // Individual overrides must not affect an Owner.
    if (targetUser.is_owner === true) {
      throw new RbacManagementError(
        "Individual permission overrides cannot restrict an Owner.",
        403
      );
    }

    // Verify permission.
    const permissionResult = await client.query<{
      id: string;
    }>(
      `
      SELECT id
      FROM permissions
      WHERE code = $1
      `,
      [data.permissionCode]
    );

    const permission = permissionResult.rows[0];

    if (!permission) {
      throw new RbacManagementError(
        "Unknown permission code.",
        404
      );
    }

    // Capture previous override.
    const previousResult = await client.query<{
      effect: PermissionEffect;
    }>(
      `
      SELECT effect
      FROM user_permissions
      WHERE user_id = $1
        AND permission_id = $2
      FOR UPDATE
      `,
      [data.userId, permission.id]
    );

    const previous = previousResult.rows[0] ?? null;

    const updated = await upsertUserPermissionOverride(
      client,
      {
        userId: data.userId,
        permissionId: permission.id,
        effect,
        assignedBy: data.assignedBy,
      }
    );

    await insertAuditLog(client, {
      tableName: "user_permissions",
      recordId: permission.id,
      action: previous ? "UPDATE" : "CREATE",
      oldValues: previous
        ? {
            user_id: data.userId,
            permission_code: data.permissionCode,
            effect: previous.effect,
          }
        : null,
      newValues: {
        user_id: data.userId,
        permission_code: data.permissionCode,
        effect,
      },
      performedBy: data.assignedBy,
      performedRole: "OWNER",
      permissionUsed: "user.permission.manage",
    });

    return updated;
  });
}

// =====================================================
// REMOVE USER PERMISSION OVERRIDE
// =====================================================

export async function clearUserPermissionOverride(
  userId: string,
  permissionCode: string,
  performedBy: string
): Promise<boolean> {
  return withTransaction(async (client) => {
    // Lock and verify the target user.
    const userResult = await client.query<{
      id: string;
      is_owner: boolean | null;
    }>(
      `
      SELECT
        u.id,
        r.is_owner
      FROM "user" u
      LEFT JOIN user_roles ur ON ur.user_id = u.id
      LEFT JOIN roles r ON r.id = ur.role_id
      WHERE u.id = $1
      FOR UPDATE OF u
      `,
      [userId]
    );

    const targetUser = userResult.rows[0];

    if (!targetUser) {
      throw new RbacManagementError(
        "Target user not found.",
        404
      );
    }

    if (targetUser.is_owner === true) {
      throw new RbacManagementError(
        "Owner permission overrides cannot be modified.",
        403
      );
    }

    const permissionResult = await client.query<{
      id: string;
    }>(
      `
      SELECT id
      FROM permissions
      WHERE code = $1
      `,
      [permissionCode]
    );

    const permission = permissionResult.rows[0];

    if (!permission) {
      throw new RbacManagementError(
        "Unknown permission code.",
        404
      );
    }

    // Capture the old override before deleting it.
    const previousResult = await client.query<{
      effect: PermissionEffect;
    }>(
      `
      SELECT effect
      FROM user_permissions
      WHERE user_id = $1
        AND permission_id = $2
      FOR UPDATE
      `,
      [userId, permission.id]
    );

    const previous = previousResult.rows[0];

    const removed = await removeUserPermissionOverride(
      client,
      userId,
      permission.id
    );

    if (removed && previous) {
      await insertAuditLog(client, {
        tableName: "user_permissions",
        recordId: permission.id,
        action: "DELETE",
        oldValues: {
          user_id: userId,
          permission_code: permissionCode,
          effect: previous.effect,
        },
        newValues: null,
        performedBy,
        performedRole: "OWNER",
        permissionUsed: "user.permission.manage",
      });
    }

    return removed;
  });
}

// =====================================================
// DELETE CUSTOM ROLE
// =====================================================

export async function removeCustomRole(
  roleId: string,
  performedBy: string
): Promise<void> {
  await withTransaction(async (client) => {
    const roleResult = await client.query<{
      id: string;
      code: string;
      name: string;
      description: string | null;
      is_system: boolean;
      is_owner: boolean;
    }>(
      `
      SELECT
        id,
        code,
        name,
        description,
        is_system,
        is_owner
      FROM roles
      WHERE id = $1
      FOR UPDATE
      `,
      [roleId]
    );

    const role = roleResult.rows[0];

    if (!role) {
      throw new RbacManagementError(
        "Role not found.",
        404
      );
    }

    if (role.is_system || role.is_owner) {
      throw new RbacManagementError(
        "System roles cannot be deleted.",
        403
      );
    }

    const deleted = await deleteCustomRole(
      client,
      roleId
    );

    if (!deleted) {
      throw new RbacManagementError(
        "This role is assigned to one or more users. Reassign those users before deleting it.",
        409
      );
    }

    await insertAuditLog(client, {
      tableName: "roles",
      recordId: roleId,
      action: "DELETE",
      oldValues: {
        code: role.code,
        name: role.name,
        description: role.description,
      },
      newValues: null,
      performedBy,
      performedRole: "OWNER",
      permissionUsed: "role.permissions.manage",
    });
  });
}
