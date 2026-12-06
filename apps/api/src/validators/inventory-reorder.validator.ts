import { z } from "zod";

// NUMERIC(20,8) is transported as a string so no precision is lost in JavaScript.
const decimalPattern = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/;
const quantity = z.string().regex(decimalPattern, "Use a nonnegative decimal with up to 12 integer and 8 fractional digits.");
function scaled(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole!) * 100_000_000n + BigInt(fraction.padEnd(8, "0"));
}
export const reorderParamsSchema = z.object({
  productVariantId: z.string().uuid(), locationId: z.string().uuid(),
});
export const reorderListSchema = z.object({
  product_variant_id: z.string().uuid().optional(),
  location_id: z.string().uuid().optional(),
  search: z.string().trim().max(150).default(""),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export const upsertReorderSchema = z.object({
  minimum_quantity: quantity,
  target_quantity: quantity.nullable().optional(),
}).strict().refine(
  value => value.target_quantity == null || !decimalPattern.test(value.target_quantity) || !decimalPattern.test(value.minimum_quantity) || scaled(value.target_quantity) >= scaled(value.minimum_quantity),
  { path: ["target_quantity"], message: "Target must be at least the minimum quantity." },
);
export type ReorderListQuery = z.infer<typeof reorderListSchema>;
export type UpsertReorderInput = z.infer<typeof upsertReorderSchema>;
