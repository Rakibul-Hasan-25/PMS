import { z } from "zod";

const uuid = z.string().uuid("Invalid ID");
const quantity = z.coerce.number().positive("Quantity must be greater than zero");

export const locationIdSchema = z.object({ id: uuid });

const locationFieldsSchema = z.object({
  parent_id: uuid.nullable().optional(),
  code: z.string().trim().min(2).max(50).regex(/^[A-Za-z0-9_-]+$/).transform((value) => value.toUpperCase()),
  name: z.string().trim().min(1).max(150),
  location_type: z.enum(["STORE_ROOM", "SHELF", "COUNTER", "REFRIGERATOR", "FREEZER", "DISPLAY", "OTHER"]),
  description: z.string().trim().max(1_000).nullable().optional(),
  minimum_temperature: z.coerce.number().finite().nullable().optional(),
  maximum_temperature: z.coerce.number().finite().nullable().optional(),
});

function validTemperatureRange(value: {
  minimum_temperature?: number | null | undefined;
  maximum_temperature?: number | null | undefined;
}) {
  return value.minimum_temperature == null || value.maximum_temperature == null || value.minimum_temperature <= value.maximum_temperature;
}

export const createLocationSchema = locationFieldsSchema.refine(
  validTemperatureRange,
  { message: "Minimum temperature cannot exceed maximum temperature." },
);

export const updateLocationSchema = locationFieldsSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, "At least one field must be provided")
  .refine(validTemperatureRange, {
    message: "Minimum temperature cannot exceed maximum temperature.",
  });

export const locationListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  status: z.enum(["all", "active", "inactive"]).default("active"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const balanceListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  location_id: uuid.optional(),
  product_variant_id: uuid.optional(),
  batch_id: uuid.optional(),
  low_stock_only: z.enum(["true", "false"]).transform((value) => value === "true").default(false),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const movementListQuerySchema = z.object({
  product_variant_id: uuid.optional(),
  location_id: uuid.optional(),
  batch_id: uuid.optional(),
  movement_type: z.enum(["OPENING_STOCK", "PURCHASE_RECEIPT", "SALE", "SALE_RETURN", "PURCHASE_RETURN", "ADJUSTMENT_IN", "ADJUSTMENT_OUT", "TRANSFER_IN", "TRANSFER_OUT", "DAMAGE", "EXPIRED", "CORRECTION"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const batchListQuerySchema = z.object({
  product_variant_id: uuid.optional(),
  expiry_before: z.coerce.date().optional(),
  expired_only: z.coerce.boolean().default(false),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const serialListQuerySchema = z.object({
  product_variant_id: uuid.optional(),
  location_id: uuid.optional(),
  status: z.enum(["AVAILABLE", "SOLD", "RETURNED", "DAMAGED", "LOST"]).optional(),
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const expiryAlertQuerySchema = z.object({
  days: z.coerce.number().int().min(0).max(365).default(90),
  location_id: uuid.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const openingQuantity = z.union([z.string(), z.number().finite()]).transform(String)
  .refine(value => /^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/.test(value) && /[1-9]/.test(value),
    "Use a positive decimal with at most 12 integer and 8 fractional digits.")
  .transform(value => value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value);

const openingUnitCost = z.union([z.string(), z.number().finite()]).transform(String)
  .refine(value => /^(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?$/.test(value),
    "Use a non-negative unit cost with at most 12 integer and 4 fractional digits.");

const openingBatchSchema = z.object({
  batch_number: z.string().trim().min(1).max(150),
  manufacture_date: z.iso.date().nullable().optional(),
  expiry_date: z.iso.date().nullable().optional(),
}).strict();

export const openingStockSchema = z.object({
  product_variant_id: uuid,
  location_id: uuid,
  batch_id: uuid.optional(),
  batch: openingBatchSchema.optional(),
  serial_numbers: z.array(z.string().trim().min(1).max(150)).min(1).max(500).optional(),
  quantity: openingQuantity,
  unit_id: uuid,
  unit_cost: openingUnitCost.optional(),
  notes: z.string().trim().max(1_000).nullable().optional(),
  idempotency_key: uuid,
}).strict().refine(value => !(value.batch && value.batch_id), "Provide a batch ID or new batch details, not both.")
  .refine(value => !value.serial_numbers || new Set(value.serial_numbers.map(s => s.toUpperCase())).size === value.serial_numbers.length,
    "Serial numbers must be unique.");

const adjustmentItemSchema = z.object({
  product_variant_id: uuid, location_id: uuid, batch_id: uuid.optional(), unit_id: uuid,
  direction: z.enum(["INCREASE", "DECREASE"]), quantity,
  reason: z.string().trim().min(1).max(500), notes: z.string().trim().max(1_000).nullable().optional(),
});
export const createAdjustmentSchema = z.object({
  adjustment_reason: z.string().trim().min(1).max(500), notes: z.string().trim().max(1_000).nullable().optional(),
  items: z.array(adjustmentItemSchema).min(1).max(500),
});
export const adjustmentIdSchema = z.object({ id: uuid });
export const rejectAdjustmentSchema = z.object({ rejection_reason: z.string().trim().min(1).max(1_000) });
export const adjustmentListQuerySchema = z.object({ status: z.enum(["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "POSTED", "CANCELLED"]).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) });
export type CreateAdjustmentInput = z.infer<typeof createAdjustmentSchema>;

export const createTransferSchema = z.object({
  source_location_id: uuid, destination_location_id: uuid,
  reason: z.string().trim().max(500).nullable().optional(), notes: z.string().trim().max(1_000).nullable().optional(),
  items: z.array(z.object({ product_variant_id: uuid, batch_id: uuid.optional(), inventory_serial_id: uuid.optional(), unit_id: uuid, quantity, notes: z.string().trim().max(1_000).nullable().optional() })).min(1).max(500),
}).refine((value) => value.source_location_id !== value.destination_location_id, { message: "Source and destination must differ." });
export const transferIdSchema = z.object({ id: uuid });
export const rejectTransferSchema = z.object({ rejection_reason: z.string().trim().min(1).max(1_000) });
export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export type CreateLocationInput = z.infer<typeof createLocationSchema>;
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;
export type OpeningStockInput = z.infer<typeof openingStockSchema>;