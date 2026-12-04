import { z } from "zod";

const barcodeValueSchema = z
  .string()
  .trim()
  .min(1, "Barcode value is required.")
  .max(255, "Barcode value is too long.");

export const variantBarcodeParamsSchema = z.object({
  variantId: z.string().uuid("Invalid product variant ID."),
});

export const barcodeIdParamsSchema = z.object({
  barcodeId: z.string().uuid("Invalid barcode ID."),
});

export const createProductBarcodeSchema = z.object({
  barcode_value: barcodeValueSchema,
  barcode_type: z
    .enum(["MANUFACTURER", "INTERNAL", "LEGACY"])
    .default("INTERNAL"),
  is_primary: z.boolean().default(false),
});

export const updateProductBarcodeSchema = z
  .object({
    barcode_value: barcodeValueSchema.optional(),
    barcode_type: z
      .enum(["MANUFACTURER", "INTERNAL", "LEGACY"])
      .optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided."
  );

export const barcodeLookupParamsSchema = z.object({
  barcodeValue: barcodeValueSchema,
});

export type CreateProductBarcodeInput = z.infer<
  typeof createProductBarcodeSchema
>;

export type UpdateProductBarcodeInput = z.infer<
  typeof updateProductBarcodeSchema
>;