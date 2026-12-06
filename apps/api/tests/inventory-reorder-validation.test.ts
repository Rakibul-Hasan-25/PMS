import { test } from "node:test";
import assert from "node:assert/strict";
import { reorderListSchema, reorderParamsSchema, upsertReorderSchema } from "../src/validators/inventory-reorder.validator.js";

test("accepts nonnegative decimal thresholds and an optional target", () => {
  for (const input of [
    { minimum_quantity: "0" },
    { minimum_quantity: "2.00000001", target_quantity: "3" },
    { minimum_quantity: "999999999999.99999999", target_quantity: "999999999999.99999999" },
    { minimum_quantity: "0", target_quantity: null },
  ]) assert.equal(upsertReorderSchema.safeParse(input).success, true);
});

test("rejects negative, invalid and out-of-range thresholds", () => {
  for (const minimum_quantity of ["-1", "1.000000001", "1000000000000", "NaN", "1e2", "", null]) {
    assert.equal(upsertReorderSchema.safeParse({ minimum_quantity }).success, false, String(minimum_quantity));
  }
});

test("compares decimal targets precisely at NUMERIC(20,8) scale", () => {
  assert.equal(upsertReorderSchema.safeParse({ minimum_quantity: "999999999999.99999999", target_quantity: "999999999999.99999998" }).success, false);
  assert.equal(upsertReorderSchema.safeParse({ minimum_quantity: "0.00000001", target_quantity: "0" }).success, false);
  assert.equal(upsertReorderSchema.safeParse({ minimum_quantity: "0.00000001", target_quantity: "0.00000001" }).success, true);
});

test("validates resource IDs, filters and pagination", () => {
  const id = "7f73304c-21b7-410a-ab8d-0938adeff100";
  assert.equal(reorderParamsSchema.safeParse({ productVariantId: id, locationId: id }).success, true);
  assert.equal(reorderParamsSchema.safeParse({ productVariantId: "invalid", locationId: id }).success, false);
  assert.equal(reorderListSchema.safeParse({ location_id: "invalid" }).success, false);
  assert.equal(reorderListSchema.safeParse({ limit: "101" }).success, false);
  assert.equal(reorderListSchema.safeParse({ page: "0" }).success, false);
  assert.equal(reorderListSchema.safeParse({ product_variant_id: id, location_id: id }).success, true);
});
