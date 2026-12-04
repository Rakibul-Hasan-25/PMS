
import {
  findPermissionByCode,
  findUserPermissionOverride,
  findUserRoleWithDetails,
  roleHasPermission,
} from "../repositories/rbac.repository.js";

import type {
  PermissionCheckResult,
} from "../types/rbac.types.js";

export class AuthorizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

/**
 * Evaluates whether a user has a particular permission.
 *
 * Evaluation priority:
 * 1. Verify that the permission exists.
 * 2. Owner full-control rule.
 * 3. Individual user permission override.
 * 4. Primary role permission.
 * 5. Deny by default.
 */
export async function checkPermission(
  userId: string,
  permissionCode: string
): Promise<PermissionCheckResult> {

  // Step 1: Validate the requested permission.
  const permission = await findPermissionByCode(permissionCode);

  if (!permission) {
    throw new AuthorizationError(
      `Unknown permission: ${permissionCode}`
    );
  }

  // Step 2: Find the user's assigned role.
  const userRole = await findUserRoleWithDetails(userId);

  if (!userRole) {
    return {
      allowed: false,
      permission: permissionCode,
      reason: "PERMISSION_NOT_ASSIGNED",
    };
  }

  // Step 3: Owner always has full control.
  if (userRole.role.is_owner) {
    return {
      allowed: true,
      permission: permissionCode,
      reason: "OWNER",
    };
  }

  // Step 4: Check individual user permission override.
  const override = await findUserPermissionOverride(
    userId,
    permissionCode
  );

  if (override) {
    return {
      allowed: override.effect === "ALLOW",
      permission: permissionCode,
      reason:
        override.effect === "ALLOW"
          ? "USER_OVERRIDE_ALLOW"
          : "USER_OVERRIDE_DENY",
    };
  }

  // Step 5: Check the user's primary role permissions.
  const hasRolePermission = await roleHasPermission(
    userRole.role_id,
    permissionCode
  );

  if (hasRolePermission) {
    return {
      allowed: true,
      permission: permissionCode,
      reason: "ROLE_PERMISSION",
    };
  }

  // Step 6: Deny by default.
  return {
    allowed: false,
    permission: permissionCode,
    reason: "PERMISSION_NOT_ASSIGNED",
  };
}

/**
 * Convenience function for checking access.
 */
export async function hasPermission(
  userId: string,
  permissionCode: string
): Promise<boolean> {
  const result = await checkPermission(userId, permissionCode);

  return result.allowed;
}
