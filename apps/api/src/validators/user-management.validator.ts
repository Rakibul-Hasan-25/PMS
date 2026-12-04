
import { z } from "zod";

export const listUsersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const userIdParamSchema = z.object({
  userId: z.string().trim().min(1).max(255),
});

export const suspendUserSchema = z.object({
  reason: z.string().trim().min(3).max(1000),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type SuspendUserInput = z.infer<typeof suspendUserSchema>;

export const changeUserRoleSchema = z.object({
  roleCode: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9_-]+$/),
});

export type ChangeUserRoleInput = z.infer<
  typeof changeUserRoleSchema
>;
