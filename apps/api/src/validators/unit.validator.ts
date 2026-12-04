import { z } from "zod";

const unitFields = {
  code: z
    .string()
    .trim()
    .min(1, "Unit code is required.")
    .max(30)
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Unit code may contain only letters, numbers, hyphens and underscores."
    )
    .transform((value) => value.toUpperCase()),

  name: z
    .string()
    .trim()
    .min(1, "Unit name is required.")
    .max(100),

  symbol: z
    .string()
    .trim()
    .max(20)
    .nullable()
    .optional(),

  allows_fraction: z.boolean().optional(),
};

export const createUnitSchema = z.object(unitFields);

export const updateUnitSchema = z
  .object({
    code: unitFields.code.optional(),
    name: unitFields.name.optional(),
    symbol: unitFields.symbol,
    allows_fraction: unitFields.allows_fraction,
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    "At least one field must be provided."
  );

export const unitIdSchema = z.object({
  id: z.string().uuid("Invalid unit ID."),
});

export const unitListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  status: z.enum(["all", "active", "inactive"]).default("active"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateUnitInput = z.infer<typeof createUnitSchema>;
export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;