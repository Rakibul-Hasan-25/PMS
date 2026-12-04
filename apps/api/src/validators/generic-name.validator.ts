
import { z } from "zod";

export const createGenericNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Generic name is required")
    .max(150, "Generic name cannot exceed 150 characters"),
});
export const updateGenericNameSchema = z.object({
    name: z
      .string()
      .trim()
      .min(1, "Generic name is required")
      .max(150, "Generic name cannot exceed 150 characters"),
  });
  
  export const genericNameIdSchema = z.object({
    id: z.string().uuid("Invalid generic name ID"),
  });
  export const genericNameListQuerySchema = z.object({
    search: z.string().trim().max(150).optional().default(""),
  
    page: z.coerce
      .number()
      .int()
      .min(1)
      .default(1),
  
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(10),
  });