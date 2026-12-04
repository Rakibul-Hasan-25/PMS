
import { z } from "zod";

export const createManufacturerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Manufacturer name is required")
    .max(150, "Manufacturer name cannot exceed 150 characters"),
});

export const updateManufacturerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Manufacturer name is required")
    .max(150, "Manufacturer name cannot exceed 150 characters"),
});

export const manufacturerIdSchema = z.object({
  id: z.string().uuid("Invalid manufacturer ID"),
});

export const manufacturerListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type CreateManufacturerInput = z.infer<
  typeof createManufacturerSchema
>;

export type UpdateManufacturerInput = z.infer<
  typeof updateManufacturerSchema
>;
