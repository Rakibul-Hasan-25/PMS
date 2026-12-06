import { z } from "zod";

const uuid = z.string().uuid();
// Quantities travel as decimal strings to preserve PostgreSQL NUMERIC precision.
const quantity = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/)
  .refine(value => /[1-9]/.test(value), "Quantity must be positive.");
const item = z.object({
  product_variant_id: uuid, location_id: uuid, batch_id: uuid.optional(), unit_id: uuid,
  direction: z.enum(["INCREASE", "DECREASE"]), quantity,
  reason: z.string().trim().min(1).max(500), notes: z.string().trim().max(1000).nullable().optional(),
}).strict();
export const adjustmentInputSchema = z.object({
  adjustment_reason: z.string().trim().min(1).max(500), notes: z.string().trim().max(1000).nullable().optional(),
  items: z.array(item).min(1).max(500),
}).strict();
export const adjustmentIdSchema = z.object({ id: uuid });
export const rejectAdjustmentSchema = z.object({ rejection_reason: z.string().trim().min(1).max(1000) }).strict();
export const adjustmentListQuerySchema = z.object({ status: z.enum(["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "POSTED", "CANCELLED"]).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) });
export type AdjustmentInput = z.infer<typeof adjustmentInputSchema>;
