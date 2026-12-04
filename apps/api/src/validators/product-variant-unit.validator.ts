import { z } from "zod";

const conversionFactorSchema = z
  .number()
  .finite()
  .positive("Conversion factor must be greater than zero.")
  .max(999999999999)
  .refine(
    (value) => Number(value.toFixed(8)) === value,
    "Conversion factor supports a maximum of 8 decimal places."
  );

export const variantIdSchema = z.object({
  variantId: z.string().uuid("Invalid product variant ID."),
});

export const variantUnitParamsSchema = z.object({
  variantId: z.string().uuid("Invalid product variant ID."),
  unitId: z.string().uuid("Invalid unit ID."),
});

export const createProductVariantUnitSchema = z
  .object({
    unit_id: z.string().uuid("Invalid unit ID."),
    conversion_factor: conversionFactorSchema,
    is_purchase_unit: z.boolean().default(true),
    is_sale_unit: z.boolean().default(true),
    is_base_unit: z.boolean().default(false),
  })
  .refine(
    (data) => data.is_purchase_unit || data.is_sale_unit,
    {
      message:
        "A unit must be enabled for purchase, sale, or both.",
    }
  )
  .refine(
    (data) =>
      !data.is_base_unit || data.conversion_factor === 1,
    {
      message: "The base unit must have a conversion factor of 1.",
      path: ["conversion_factor"],
    }
  );

export const updateProductVariantUnitSchema = z
  .object({
    conversion_factor: conversionFactorSchema.optional(),
    is_purchase_unit: z.boolean().optional(),
    is_sale_unit: z.boolean().optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field must be provided."
  )
  .refine(
    (data) =>
      !(
        data.is_purchase_unit === false &&
        data.is_sale_unit === false
      ),
    {
      message:
        "A unit must be enabled for purchase, sale, or both.",
    }
  );

export const setBaseUnitSchema = z.object({
  unit_id: z.string().uuid("Invalid unit ID."),
});

export type CreateProductVariantUnitInput = z.infer<
  typeof createProductVariantUnitSchema
>;

export type UpdateProductVariantUnitInput = z.infer<
  typeof updateProductVariantUnitSchema
>;