
import { z } from "zod";

const optionalMasterId = z
  .string()
  .uuid("Invalid master record ID")
  .nullable()
  .optional();

const optionalBarcode = z
  .string()
  .trim()
  .min(1, "Barcode cannot be empty")
  .nullable()
  .optional();

export const createMedicineSchema = z
  .object({
    product_code: z.string().trim().min(1).optional(),

    brand_name: z
      .string()
      .trim()
      .min(1, "Brand name is required"),

    generic_name_id: optionalMasterId,

    strength_id: z
      .string()
      .uuid("Invalid medicine strength ID"),

    dosage_form_id: z
      .string()
      .uuid("Invalid dosage form ID"),

    manufacturer_id: optionalMasterId,

    category_id: optionalMasterId,

    barcode: optionalBarcode,
  })
  .strict();

export const updateMedicineSchema = z
  .object({
    product_code: z.string().trim().min(1).optional(),

    brand_name: z
      .string()
      .trim()
      .min(1, "Brand name cannot be empty")
      .optional(),

    generic_name_id: optionalMasterId,

    strength_id: z
      .string()
      .uuid("Invalid medicine strength ID")
      .optional(),

    dosage_form_id: z
      .string()
      .uuid("Invalid dosage form ID")
      .optional(),

    manufacturer_id: optionalMasterId,

    category_id: optionalMasterId,

    barcode: optionalBarcode,
  })
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided"
  );

export const medicineQuerySchema = z.object({
  search: z.string().trim().optional().default(""),

  page: z.coerce
    .number()
    .int()
    .min(1)
    .default(1),

  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(10),

  include_inactive: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

export const medicineIdSchema = z.object({
  id: z.string().uuid("Invalid medicine ID"),
});
