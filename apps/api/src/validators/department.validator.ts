import { z } from "zod";

const departmentFields = {
  code: z
    .string()
    .trim()
    .min(2, "Code is required")
    .max(30)
    .regex(
      /^[A-Za-z0-9_-]+$/,
      "Code may contain only letters, numbers, hyphens and underscores"
    )
    .transform((value) => value.toUpperCase()),

  name: z
    .string()
    .trim()
    .min(1, "Department name is required")
    .max(120),

  description: z.string().trim().max(500).nullable().optional(),
};

export const createDepartmentSchema = z.object(departmentFields);

export const updateDepartmentSchema = z
  .object({
    code: departmentFields.code.optional(),
    name: departmentFields.name.optional(),
    description: departmentFields.description,
  })
  .refine(
    (value) => Object.keys(value).length > 0,
    "At least one field must be provided"
  );

export const departmentIdSchema = z.object({
  id: z.string().uuid("Invalid department ID"),
});

export const departmentListQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),
  status: z.enum(["all", "active", "inactive"]).default("active"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateDepartmentInput = z.infer<
  typeof createDepartmentSchema
>;

export type UpdateDepartmentInput = z.infer<
  typeof updateDepartmentSchema
>;