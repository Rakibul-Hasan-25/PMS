
import type { Request, Response } from "express";

import {
  getUsers,
  getUserById,
  suspendUser,
  reactivateUser,
  UserManagementError,
} from "../services/user-management.service.js";
import {

    changeUserRole

  } from "../services/user-management.service.js";

import {
  listUsersQuerySchema,
  userIdParamSchema,
  suspendUserSchema,
  changeUserRoleSchema
} from "../validators/user-management.validator.js";

function sendUserManagementError(
  res: Response,
  error: unknown
): void {
  if (error instanceof UserManagementError) {
    res.status(error.statusCode).json({
      success: false,
      message: error.message,
    });
    return;
  }

  console.error("User management error:", error);

  res.status(500).json({
    success: false,
    message: "An unexpected error occurred while managing users.",
  });
}

export async function listUsersController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const validation = listUsersQuerySchema.safeParse(req.query);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid pagination parameters.",
        errors: validation.error.issues,
      });
      return;
    }

    const result = await getUsers(validation.data);

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    sendUserManagementError(res, error);
  }
}

export async function getUserController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const validation = userIdParamSchema.safeParse(req.params);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid user ID.",
        errors: validation.error.issues,
      });
      return;
    }

    const user = await getUserById(validation.data.userId);

    res.status(200).json({
      success: true,
      user,
    });
  } catch (error) {
    sendUserManagementError(res, error);
  }
}

export async function suspendUserController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const paramsValidation = userIdParamSchema.safeParse(req.params);

    if (!paramsValidation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid user ID.",
        errors: paramsValidation.error.issues,
      });
      return;
    }

    const bodyValidation = suspendUserSchema.safeParse(req.body);

    if (!bodyValidation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid suspension details.",
        errors: bodyValidation.error.issues,
      });
      return;
    }

    if (!req.authUser) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const user = await suspendUser({
      userId: paramsValidation.data.userId,
      changedBy: req.authUser.id,
      reason: bodyValidation.data.reason,
    });

    res.status(200).json({
      success: true,
      message: "User suspended successfully.",
      user,
    });
  } catch (error) {
    sendUserManagementError(res, error);
  }
}

export async function reactivateUserController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const validation = userIdParamSchema.safeParse(req.params);

    if (!validation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid user ID.",
        errors: validation.error.issues,
      });
      return;
    }

    if (!req.authUser) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const user = await reactivateUser({
      userId: validation.data.userId,
      changedBy: req.authUser.id,
    });

    res.status(200).json({
      success: true,
      message: "User reactivated successfully.",
      user,
    });
  } catch (error) {
    sendUserManagementError(res, error);
  }
}

export async function changeUserRoleController(
  req: Request,
  res: Response
): Promise<void> {
  try {
    const paramsValidation = userIdParamSchema.safeParse(req.params);

    if (!paramsValidation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid user ID.",
        errors: paramsValidation.error.issues,
      });
      return;
    }

    const bodyValidation = changeUserRoleSchema.safeParse(req.body);

    if (!bodyValidation.success) {
      res.status(400).json({
        success: false,
        message: "Invalid role details.",
        errors: bodyValidation.error.issues,
      });
      return;
    }

    if (!req.authUser) {
      res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
      return;
    }

    const result = await changeUserRole({
      userId: paramsValidation.data.userId,
      changedBy: req.authUser.id,
      roleCode: bodyValidation.data.roleCode,
    });

    res.status(200).json({
      success: true,
      message: "User role updated successfully.",
      ...result,
    });
  } catch (error) {
    sendUserManagementError(res, error);
  }
}
