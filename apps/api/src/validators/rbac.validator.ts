
import { z } from "zod";

// =====================================================
// CREATE ROLE
// =====================================================

export const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),

  description: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional(),
});


// =====================================================
// UPDATE ROLE
// =====================================================

export const updateRoleParamsSchema = z.object({
  roleId: z.string().uuid(),
});

export const updateRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),

  description: z
    .string()
    .trim()
    .max(500)
    .nullable()
    .optional(),
});


// =====================================================
// REPLACE ROLE PERMISSIONS
// =====================================================

export const updateRolePermissionsParamsSchema = z.object({
  roleId: z.string().uuid(),
});

export const updateRolePermissionsSchema = z.object({
  permissionCodes: z
    .array(z.string().trim().min(1))
    .max(200),
});


// =====================================================
// SET INDIVIDUAL USER PERMISSION
// =====================================================

export const userPermissionParamsSchema = z.object({
  userId: z.string().trim().min(1).max(255),
});

export const setUserPermissionSchema = z.object({
  permissionCode: z.string().trim().min(1).max(150),

  effect: z.enum(["ALLOW", "DENY"]),
});


// =====================================================
// REMOVE INDIVIDUAL USER PERMISSION
// =====================================================

export const removeUserPermissionSchema = z.object({
  permissionCode: z.string().trim().min(1).max(150),
});


// =====================================================
// DELETE ROLE
// =====================================================

export const deleteRoleParamsSchema = z.object({
  roleId: z.string().uuid(),
});
