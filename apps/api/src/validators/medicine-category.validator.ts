
import { z } from "zod";

export const createMedicineCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Medicine category is required")
    .max(100, "Medicine category cannot exceed 100 characters"),
});

export const updateMedicineCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Medicine category is required")
    .max(100, "Medicine category cannot exceed 100 characters"),
});

export const medicineCategoryIdSchema = z.object({
  id: z.string().uuid("Invalid medicine category ID"),
});

export const medicineCategoryListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type CreateMedicineCategoryInput = z.infer<
  typeof createMedicineCategorySchema
>;

export type UpdateMedicineCategoryInput = z.infer<
  typeof updateMedicineCategorySchema
>;
