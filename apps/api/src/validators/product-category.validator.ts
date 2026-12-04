import { z } from "zod";

const categoryFields = {
  department_id: z.string().uuid("Invalid department ID"),
  parent_id: z.string().uuid("Invalid parent category ID").nullable().optional(),
  code: z.string().trim().max(50).nullable().optional(),
  name: z.string().trim().min(1, "Category name is required").max(120),
  description: z.string().trim().max(500).nullable().optional(),
};

export const createProductCategorySchema = z.object(categoryFields);

export const updateProductCategorySchema = z.object({
  parent_id: categoryFields.parent_id,
  code: categoryFields.code,
  name: categoryFields.name.optional(),
  description: categoryFields.description,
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