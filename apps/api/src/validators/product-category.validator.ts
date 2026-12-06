import { z } from "zod";

const categoryFields = {
  department_id: z.string().uuid("Invalid department ID"),
  parent_id: z.string().uuid("Invalid parent category ID").nullable().optional(),
  code: z.string().trim().max(50).nullable().optional(),
  name: z.string().trim().min(1, "Category name is required").max(120),
  description: z.string().trim().max(500).nullable().optional(),
  product_type: z.enum(["GENERAL", "MEDICINE", "BOTH"]).default("BOTH"),
};

export const createProductCategorySchema = z.object({
  ...categoryFields,
  attributes: z.array(z.object({
    name: z.string().trim().min(1).max(120),
    data_type: z.enum(["TEXT", "NUMBER", "BOOLEAN", "DATE"]).default("TEXT"),
    unit_label: z.string().trim().max(30).nullable().optional(),
    is_required: z.boolean().default(false),
  })).max(50).default([]),
}).refine(value => new Set(value.attributes.map(a => a.name.toLowerCase())).size === value.attributes.length, "Attribute names must be unique");

export const updateProductCategorySchema = z.object({
  parent_id: categoryFields.parent_id,
  code: categoryFields.code,
  name: categoryFields.name.optional(),
  description: categoryFields.description,
  product_type: categoryFields.product_type.optional(),
}).refine(
  (value) => Object.keys(value).length > 0,
  "At least one field must be provided"
);

export const productCategoryIdSchema = z.object({
  id: z.string().uuid("Invalid category ID"),
});

export const productCategoryListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  department_id: z.string().uuid().optional(),
  level: z.enum(["all", "root", "child"]).default("all"),
  status: z.enum(["all", "active", "inactive"]).default("active"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const archivedProductCategoryQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  department_id: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateProductCategoryInput = z.infer<
  typeof createProductCategorySchema
>;

export type UpdateProductCategoryInput = z.infer<
  typeof updateProductCategorySchema
>;
