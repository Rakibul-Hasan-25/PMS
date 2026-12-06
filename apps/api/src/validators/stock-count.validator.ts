import { z } from "zod";

const uuid = z.string().uuid();
const notes = z.string().trim().max(1_000).nullable().optional();

export const createStockCountSchema = z.object({
  notes,
  items: z.array(z.object({
    product_variant_id: uuid,
    location_id: uuid,
    batch_id: uuid.optional(),
    unit_id: uuid,
    counted_quantity: z.number().finite().nonnegative(),
    notes,
  }).strict()).min(1).max(500),
}).strict();

export const stockCountIdSchema = z.object({ id: uuid });
export const stockCountItemIdSchema = z.object({ id: uuid, itemId: uuid });
export const updateStockCountItemSchema = z.object({
  counted_quantity: z.number().finite().nonnegative(),
  notes,
}).strict();
export const rejectStockCountSchema = z.object({ rejection_reason: z.string().trim().min(1).max(1_000) }).strict();
export const stockCountListSchema = z.object({
  status: z.enum(["DRAFT", "IN_PROGRESS", "SUBMITTED", "APPROVED", "REJECTED", "POSTED", "CANCELLED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateStockCountInput = z.infer<typeof createStockCountSchema>;
export type UpdateStockCountItemInput = z.infer<typeof updateStockCountItemSchema>;
