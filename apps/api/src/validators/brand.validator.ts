import { z } from "zod";

const brandFields = {
  name: z.string().trim().min(1, "Brand name is required").max(150),
  description: z.string().trim().max(500).nullable().optional(),
  product_type: z.enum(["GENERAL", "MEDICINE", "BOTH"]).default("BOTH"),
};

export const createBrandSchema = z.object(brandFields);

export const updateBrandSchema = z.object({
  name: brandFields.name.optional(),
  description: brandFields.description,
  product_type: brandFields.product_type.optional(),
}).refine(
  (value) => Object.keys(value).length > 0,
  "At least one field must be provided"
);

export const brandIdSchema = z.object({
  id: z.string().uuid("Invalid brand ID"),
});

export const brandListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  status: z.enum(["all", "active", "inactive"]).default("active"),
  product_type: z.enum(["GENERAL", "MEDICINE"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const archivedBrandQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateBrandInput = z.infer<typeof createBrandSchema>;
export type UpdateBrandInput = z.infer<typeof updateBrandSchema>;
