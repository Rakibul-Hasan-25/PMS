
import {
  findManagedUserById,
  listUsers,
  updateUserAccountStatus,
  deleteUserSessions,
  type AccountStatus,
  type ManagedUser,
} from "../repositories/user-management.repository.js";

import { withTransaction } from "../utils/with-transaction.js";

import { assignUserRole } from "../repositories/rbac-write.repository.js";
import { insertAuditLog } from "../repositories/audit-write.repository.js";
export class UserManagementError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "UserManagementError";
  }
}

export async function getUsers(input?: {
  limit?: number;
  offset?: number;
}): Promise<{
  users: ManagedUser[];
  total: number;
  limit: number;
  offset: number;
}> {
  const limit = input?.limit ?? 50;
  const offset = input?.offset ?? 0;

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new UserManagementError(
      "Limit must be between 1 and 100.",
      400
    );
  }

  if (!Number.isInteger(offset) || offset < 0) {
    throw new UserManagementError(
      "Offset must be a non-negative integer.",
      400
    );
  }

  const result = await listUsers(limit, offset);

  return {
    ...result,
    limit,
    offset,
  };
}

export async function getUserById(
  userId: string
): Promise<ManagedUser> {
  const user = await findManagedUserById(userId);

  if (!user) {
    throw new UserManagementError(
      "User not found.",
      404
    );
  }

  return user;
}

async function changeAccountStatus(input: {
  userId: string;
  changedBy: string;
  status: AccountStatus;
  reason?: string;
}): Promise<ManagedUser> {
  if (input.userId === input.changedBy) {
    throw new UserManagementError(
      "You cannot change your own account status.",
      403
    );
  }

  const targetUser = await findManagedUserById(input.userId);

  if (!targetUser) {
    throw new UserManagementError(
      "User not found.",
      404
    );
  }

  if (targetUser.is_owner) {
    throw new UserManagementError(
      "The Owner account cannot be suspended or modified through user management.",
      403
    );
  }

  if (targetUser.account_status === input.status) {
    return targetUser;
  }

  if (
    input.status === "SUSPENDED" &&
    (!input.reason || input.reason.trim().length < 3)
  ) {
    throw new UserManagementError(
      "A suspension reason of at least 3 characters is required.",
      400
    );
  }

  
  await withTransaction(async (client) => {
    const statusRecordId = await updateUserAccountStatus(client, {
      userId: input.userId,
      status: input.status,
      changedBy: input.changedBy,
      reason:
        input.status === "SUSPENDED"
          ? input.reason!.trim()
          : null,
    });

    if (input.status === "SUSPENDED") {
      await deleteUserSessions(client, input.userId);
    }

    await insertAuditLog(client, {
      tableName: "user_account_status",
      recordId: statusRecordId,
      action:
        input.status === "SUSPENDED"
          ? "DEACTIVATE"
          : "ACTIVATE",
      oldValues: {
        user_id: input.userId,
        account_status: targetUser.account_status,
        suspension_reason: targetUser.suspension_reason,
      },
      newValues: {
        user_id: input.userId,
        account_status: input.status,
        suspension_reason:
          input.status === "SUSPENDED"
            ? input.reason!.trim()
            : null,
      },
      performedBy: input.changedBy,
      performedRole: "OWNER",
      permissionUsed:
        input.status === "SUSPENDED"
          ? "user.suspend"
          : "user.reactivate",
    });
  });


  const updatedUser = await findManagedUserById(input.userId);

  if (!updatedUser) {
    throw new UserManagementError(
      "User could not be retrieved after updating.",
      500
    );
  }

  return updatedUser;
}

export async function suspendUser(input: {
  userId: string;
  changedBy: string;
  reason: string;
}): Promise<ManagedUser> {
  return changeAccountStatus({
    ...input,
    status: "SUSPENDED",
  });
}

export async function reactivateUser(input: {
  userId: string;
  changedBy: string;
}): Promise<ManagedUser> {
  return changeAccountStatus({
    ...input,
    status: "ACTIVE",
  });
}

export async function changeUserRole(input: {
  userId: string;
  changedBy: string;
  roleCode: string;
}): Promise<{
  userId: string;
  previousRole: {
    code: string;
    name: string;
  } | null;
  newRole: {
    code: string;
    name: string;
  };
}> {
  if (input.userId === input.changedBy) {
    throw new UserManagementError(
      "You cannot change your own role.",
      403
    );
  }

  try {
    const assignment = await withTransaction(async (client) => {
      const result = await assignUserRole(client, {
        userId: input.userId,
        roleCode: input.roleCode,
        assignedBy: input.changedBy,
      });

      if (
        result.previousRoleId === result.newRoleId
      ) {
        return result;
      }

      await insertAuditLog(client, {
        tableName: "user_roles",
        recordId: result.newRoleId,
        action: result.previousRoleId ? "UPDATE" : "CREATE",
        oldValues: result.previousRoleId
          ? {
              user_id: result.userId,
              role_id: result.previousRoleId,
              role_code: result.previousRoleCode,
              role_name: result.previousRoleName,
            }
          : null,
        newValues: {
          user_id: result.userId,
          role_id: result.newRoleId,
          role_code: result.newRoleCode,
          role_name: result.newRoleName,
        },
        performedBy: input.changedBy,
        performedRole: "OWNER",
        permissionUsed: "user.assign_role",
      });

      return result;
    });

    return {
      userId: assignment.userId,
      previousRole: assignment.previousRoleCode
        ? {
            code: assignment.previousRoleCode,
            name: assignment.previousRoleName!,
          }
        : null,
      newRole: {
        code: assignment.newRoleCode,
        name: assignment.newRoleName,
      },
    };
  } catch (error) {
    if (error instanceof Error) {
      switch (error.message) {
        case "TARGET_USER_NOT_FOUND":
          throw new UserManagementError("User not found.", 404);

        case "OWNER_ROLE_PROTECTED":
          throw new UserManagementError(
            "The Owner account's role cannot be changed.",
            403
          );

        case "ROLE_NOT_FOUND":
          throw new UserManagementError("Role not found.", 404);

        case "OWNER_ROLE_ASSIGNMENT_NOT_ALLOWED":
          throw new UserManagementError(
            "The Owner role cannot be assigned through user management.",
            403
          );
      }
    }

    throw error;
  }
}
