
import { z } from "zod";

export const auditHistoryParamsSchema = z.object({
  recordId: z.uuid(),
});

export const auditHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const auditLogListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),

  limit: z.coerce.number().int().min(1).max(100).default(20),

  tableName: z.string().trim().min(1).max(100).optional(),

  action: z.enum([
    "CREATE",
    "UPDATE",
    "DELETE",
    "RESTORE",
    "ACTIVATE",
    "DEACTIVATE",
  ]).optional(),

  performedBy: z.string().trim().min(1).max(255).optional(),

  from: z.coerce.date().optional(),

  to: z.coerce.date().optional(),
}).superRefine((data, context) => {
  if (data.from && data.to && data.from > data.to) {
    context.addIssue({
      code: "custom",
      path: ["to"],
      message: "End date must be later than or equal to start date.",
    });
  }
});
