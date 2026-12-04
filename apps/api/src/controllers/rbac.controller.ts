
import type { Request, Response } from "express";

import {
  listRoles,
  listPermissions,
  findRoleById,
  listRolePermissions,
  listUserPermissionOverrides,
} from "../repositories/rbac.repository.js";

import {
  createCustomRole,
  updateRoleDetails,
  updateRolePermissions,
  removeCustomRole,
  setUserPermissionOverride,
  clearUserPermissionOverride,
  RbacManagementError,
} from "../services/rbac-management.service.js";

import {
  createRoleSchema,
  updateRoleParamsSchema,
  updateRoleSchema,
  updateRolePermissionsParamsSchema,
  updateRolePermissionsSchema,
  userPermissionParamsSchema,
  setUserPermissionSchema,
  removeUserPermissionSchema,
  deleteRoleParamsSchema,
} from "../validators/rbac.validator.js";

// =====================================================
// AUTHENTICATED USER HELPER
// =====================================================

function getAuthenticatedUserId(
  req: Request,
  res: Response
): string | null {
  if (!req.authUser) {
    res.status(401).json({
      success: false,
      message: "Authentication required.",
    });

    return null;
  }

  return req.authUser.id;
}

// =====================================================
// ERROR HANDLER
// =====================================================

function handleControllerError(
  res: Response,
  error: unknown,
  operation: string
): void {
  if (error instanceof RbacManagementError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });

    return;
  }

  console.error(`${operation} failed:`, error);

  res.status(500).json({
    success: false,
    message: `${operation} failed.`,
  });
}

// =====================================================
// GET ROLES
// =====================================================

export async function getRoles(
  _req: Request,
  res: Response
): Promise<void> {
  try {
    const roles = await listRoles();

    res.status(200).json({
      success: true,
      data: roles,
    });
  } catch (error) {
    handleControllerError(res, error, "Fetching roles");
  }
}

// =====================================================
// GET PERMISSIONS
// =====================================================

export async function getPermissions(
  _req: Request,
  res: Response
): Promise<void> {
  try {
    const permissions = await listPermissions();

    res.status(200).json({
      success: true,
      data: permissions,
    });
  } catch (error) {
    handleControllerError(res, error, "Fetching permissions");
  }
}

// =====================================================
// GET PERMISSIONS ASSIGNED TO A ROLE
// =====================================================

export async function getRolePermissions(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = updateRolePermissionsParamsSchema.safeParse(
    req.params
  );

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid role ID.",
      errors: parsed.error.issues,
    });

    return;
  }

  try {
    const role = await findRoleById(parsed.data.roleId);

    if (!role) {
      res.status(404).json({
        success: false,
        message: "Role not found.",
      });

      return;
    }

    const permissions = await listRolePermissions(role.id);

    res.status(200).json({
      success: true,
      data: permissions,
    });
  } catch (error) {
    handleControllerError(
      res,
      error,
      "Fetching role permissions"
    );
  }
}

// =====================================================
// GET INDIVIDUAL USER PERMISSION OVERRIDES
// =====================================================

export async function getUserPermissionOverrides(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = userPermissionParamsSchema.safeParse(
    req.params
  );

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid user ID.",
      errors: parsed.error.issues,
    });

    return;
  }

  try {
    const overrides = await listUserPermissionOverrides(
      parsed.data.userId
    );

    res.status(200).json({
      success: true,
      data: overrides,
    });
  } catch (error) {
    handleControllerError(
      res,
      error,
      "Fetching user permission overrides"
    );
  }
}

// =====================================================
// CREATE CUSTOM ROLE
// =====================================================

export async function createRoleController(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = createRoleSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid role information.",
      errors: parsed.error.issues,
    });

    return;
  }

  const performedBy = getAuthenticatedUserId(req, res);

  if (!performedBy) return;

  try {
    const role = await createCustomRole({
      name: parsed.data.name,
      ...(parsed.data.description !== undefined
        ? { description: parsed.data.description }
        : {}),
      performedBy,
    });

    res.status(201).json({
      success: true,
      message: "Role created successfully.",
      data: role,
    });
  } catch (error) {
    handleControllerError(res, error, "Creating role");
  }
}

// =====================================================
// UPDATE ROLE DETAILS
// =====================================================

export async function updateRoleController(
  req: Request,
  res: Response
): Promise<void> {
  const params = updateRoleParamsSchema.safeParse(req.params);
  const body = updateRoleSchema.safeParse(req.body);

  if (!params.success || !body.success) {
    res.status(400).json({
      success: false,
      message: "Invalid role information.",
      errors: [
        ...(!params.success ? params.error.issues : []),
        ...(!body.success ? body.error.issues : []),
      ],
    });

    return;
  }

  const performedBy = getAuthenticatedUserId(req, res);

  if (!performedBy) return;

  try {
    const role = await updateRoleDetails(
      params.data.roleId,
      {
        name: body.data.name,
        ...(body.data.description !== undefined
          ? { description: body.data.description }
          : {}),
      },
      performedBy
    );

    res.status(200).json({
      success: true,
      message: "Role updated successfully.",
      data: role,
    });
  } catch (error) {
    handleControllerError(res, error, "Updating role");
  }
}

// =====================================================
// REPLACE ROLE PERMISSIONS
// =====================================================

export async function updateRolePermissionsController(
  req: Request,
  res: Response
): Promise<void> {
  const params = updateRolePermissionsParamsSchema.safeParse(
    req.params
  );

  const body = updateRolePermissionsSchema.safeParse(
    req.body
  );

  if (!params.success || !body.success) {
    res.status(400).json({
      success: false,
      message: "Invalid permission information.",
      errors: [
        ...(!params.success ? params.error.issues : []),
        ...(!body.success ? body.error.issues : []),
      ],
    });

    return;
  }

  const performedBy = getAuthenticatedUserId(req, res);

  if (!performedBy) return;

  try {
    const permissions = await updateRolePermissions(
      params.data.roleId,
      body.data.permissionCodes,
      performedBy
    );

    res.status(200).json({
      success: true,
      message: "Role permissions updated successfully.",
      data: permissions,
    });
  } catch (error) {
    handleControllerError(
      res,
      error,
      "Updating role permissions"
    );
  }
}

// =====================================================
// DELETE CUSTOM ROLE
// =====================================================

export async function deleteRoleController(
  req: Request,
  res: Response
): Promise<void> {
  const parsed = deleteRoleParamsSchema.safeParse(
    req.params
  );

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid role ID.",
      errors: parsed.error.issues,
    });

    return;
  }

  const performedBy = getAuthenticatedUserId(req, res);

  if (!performedBy) return;

  try {
    await removeCustomRole(
      parsed.data.roleId,
      performedBy
    );

    res.status(200).json({
      success: true,
      message: "Role deleted successfully.",
    });
  } catch (error) {
    handleControllerError(res, error, "Deleting role");
  }
}

// =====================================================
// SET INDIVIDUAL USER PERMISSION OVERRIDE
// =====================================================

export async function setUserPermissionController(
  req: Request,
  res: Response
): Promise<void> {
  const params = userPermissionParamsSchema.safeParse(
    req.params
  );

  const body = setUserPermissionSchema.safeParse(
    req.body
  );

  if (!params.success || !body.success) {
    res.status(400).json({
      success: false,
      message: "Invalid user permission information.",
      errors: [
        ...(!params.success ? params.error.issues : []),
        ...(!body.success ? body.error.issues : []),
      ],
    });

    return;
  }

  const performedBy = getAuthenticatedUserId(req, res);

  if (!performedBy) return;

  try {
    const override = await setUserPermissionOverride({
      userId: params.data.userId,
      permissionCode: body.data.permissionCode,
      effect: body.data.effect,
      assignedBy: performedBy,
    });

    res.status(200).json({
      success: true,
      message: "User permission override saved successfully.",
      data: override,
    });
  } catch (error) {
    handleControllerError(
      res,
      error,
      "Updating user permission"
    );
  }
}

// =====================================================
// REMOVE INDIVIDUAL USER PERMISSION OVERRIDE
// =====================================================

export async function removeUserPermissionController(
  req: Request,
  res: Response
): Promise<void> {
  const params = userPermissionParamsSchema.safeParse(
    req.params
  );

  const body = removeUserPermissionSchema.safeParse(
    req.body
  );

  if (!params.success || !body.success) {
    res.status(400).json({
      success: false,
      message: "Invalid user permission information.",
      errors: [
        ...(!params.success ? params.error.issues : []),
        ...(!body.success ? body.error.issues : []),
      ],
    });

    return;
  }

  const performedBy = getAuthenticatedUserId(req, res);

  if (!performedBy) return;

  try {
    const removed = await clearUserPermissionOverride(
      params.data.userId,
      body.data.permissionCode,
      performedBy
    );

    if (!removed) {
      res.status(404).json({
        success: false,
        message: "Permission override not found.",
      });

      return;
    }

    res.status(200).json({
      success: true,
      message: "User permission override removed successfully.",
    });
  } catch (error) {
    handleControllerError(
      res,
      error,
      "Removing user permission"
    );
  }
}
