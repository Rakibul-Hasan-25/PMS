import { z } from "zod";

const uuid = z.string().uuid();
const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
export const movementReportSchema = z.object({
  product_variant_id: uuid.optional(), location_id: uuid.optional(), batch_id: uuid.optional(),
  inventory_serial_id: uuid.optional(), movement_type: z.enum(["OPENING_STOCK","PURCHASE_RECEIPT","SALE","SALE_RETURN","PURCHASE_RETURN","ADJUSTMENT_IN","ADJUSTMENT_OUT","TRANSFER_IN","TRANSFER_OUT","DAMAGE","EXPIRED","CORRECTION"]).optional(),
  from: z.string().datetime({ offset: true }).optional(), to: z.string().datetime({ offset: true }).optional(),
  ...pagination,
}).refine(v => !v.from || !v.to || Date.parse(v.from) < Date.parse(v.to), {message:"from must precede to",path:["to"]});
export const inventoryCostReportSchema = z.object({product_variant_id:uuid.optional(),location_id:uuid.optional(),...pagination});
