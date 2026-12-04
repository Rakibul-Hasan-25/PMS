
import { z } from "zod";

export const createDosageFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Dosage form is required")
    .max(100, "Dosage form cannot exceed 100 characters"),
});

export const updateDosageFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Dosage form is required")
    .max(100, "Dosage form cannot exceed 100 characters"),
});

export const dosageFormIdSchema = z.object({
  id: z.string().uuid("Invalid dosage form ID"),
});

export const dosageFormListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type CreateDosageFormInput = z.infer<
  typeof createDosageFormSchema
>;

export type UpdateDosageFormInput = z.infer<
  typeof updateDosageFormSchema
>;
