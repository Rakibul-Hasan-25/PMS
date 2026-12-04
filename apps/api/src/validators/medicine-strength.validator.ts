
import { z } from "zod";

export const createMedicineStrengthSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Medicine strength is required")
    .max(100, "Medicine strength cannot exceed 100 characters"),
});

export const updateMedicineStrengthSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Medicine strength is required")
    .max(100, "Medicine strength cannot exceed 100 characters"),
});

export const medicineStrengthIdSchema = z.object({
  id: z.string().uuid("Invalid medicine strength ID"),
});

export const medicineStrengthListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type CreateMedicineStrengthInput = z.infer<
  typeof createMedicineStrengthSchema
>;

export type UpdateMedicineStrengthInput = z.infer<
  typeof updateMedicineStrengthSchema
>;
