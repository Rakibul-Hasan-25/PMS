import { z } from "zod";

export const productVariantIdSchema = z.object({
  variantId: z.string().uuid("Invalid product variant ID"),
});

export const productVariantAttributeParamsSchema = z.object({
  variantId: z.string().uuid("Invalid product variant ID"),
  attributeDefinitionId: z.string().uuid("Invalid attribute definition ID"),
});

export const upsertProductVariantAttributeValueSchema = z.object({
  value_text: z.string().trim().min(1, "Attribute value is required").max(1000),
});

export type UpsertProductVariantAttributeValueInput =
  z.infer<typeof upsertProductVariantAttributeValueSchema>;