import { z } from "zod";

export const createProductAttributeDefinitionSchema = z.object({
  category_id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(120),
  data_type: z.enum(["TEXT", "NUMBER", "BOOLEAN", "DATE"]),
  unit_label: z.string().trim().max(30).nullable().optional(),
  is_required: z.boolean().default(false),
});

export const updateProductAttributeDefinitionSchema = z.object({
  category_id: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  data_type: z.enum(["TEXT", "NUMBER", "BOOLEAN", "DATE"]).optional(),
  unit_label: z.string().trim().max(30).nullable().optional(),
  is_required: z.boolean().optional(),
}).refine(
  (value) => Object.keys(value).length > 0,
  "At least one field must be provided"
);

export const productAttributeDefinitionIdSchema = z.object({
  id: z.string().uuid(),
});

export const productAttributeDefinitionListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  scope: z.enum(["all", "global", "category"]).default("all"),
  category_id: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine(
  (value) => value.scope !== "category" || Boolean(value.category_id),
  {
    message: "category_id is required when scope is category",
    path: ["category_id"],
  }
);

export const archivedProductAttributeDefinitionQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateProductAttributeDefinitionInput =
  z.infer<typeof createProductAttributeDefinitionSchema>;

export type UpdateProductAttributeDefinitionInput =
  z.infer<typeof updateProductAttributeDefinitionSchema>;