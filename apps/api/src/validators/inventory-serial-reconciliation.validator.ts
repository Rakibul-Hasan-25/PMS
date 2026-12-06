import { z } from "zod";
const uuid = z.string().uuid();
export const serialReconciliationSchema = z.object({
  inventory_serial_id: uuid,
  location_id: uuid,
  action: z.enum(["MARK_LOST", "MARK_DAMAGED", "RESTORE"]),
  reason: z.string().trim().min(1).max(500),
  notes: z.string().trim().max(1000).nullable().optional(),
  idempotency_key: uuid,
}).strict();
export const serialReconciliationListSchema = z.object({
  inventory_serial_id: uuid.optional(),
  location_id: uuid.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type SerialReconciliationInput = z.infer<typeof serialReconciliationSchema>;
