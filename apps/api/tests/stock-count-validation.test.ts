import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createStockCountSchema,
  rejectStockCountSchema,
  stockCountIdSchema,
  stockCountListSchema,
} from "../src/validators/stock-count.validator.js";

const variant = "7f73304c-21b7-410a-ab8d-0938adeff102";
const location = "7f73304c-21b7-410a-ab8d-0938adeff100";
const unit = "7f73304c-21b7-410a-ab8d-0938adeff103";

const item = () => ({ product_variant_id: variant, location_id: location, unit_id: unit, counted_quantity: 0 });

test("accepts zero and fractional physical counts", () => {
  assert.equal(createStockCountSchema.safeParse({ items: [item(), { ...item(), counted_quantity: 1.5 }] }).success, true);
});

test("rejects missing items, negative and nonnumeric counts", () => {
  assert.equal(createStockCountSchema.safeParse({ items: [] }).success, false);
  for (const counted_quantity of [-1, "2", Infinity, NaN, null]) {
    assert.equal(createStockCountSchema.safeParse({ items: [{ ...item(), counted_quantity }] }).success, false);
  }
});

test("rejects malformed identifiers and client supplied snapshots", () => {
  assert.equal(createStockCountSchema.safeParse({ items: [{ ...item(), location_id: "bad" }] }).success, false);
  assert.equal(createStockCountSchema.safeParse({ items: [{ ...item(), system_quantity: 5 }] }).success, false);
  assert.equal(stockCountIdSchema.safeParse({ id: "bad" }).success, false);
});

test("validates pagination, status and rejection reason", () => {
  assert.deepEqual(stockCountListSchema.parse({}), { page: 1, limit: 20 });
  assert.equal(stockCountListSchema.safeParse({ limit: "101" }).success, false);
  assert.equal(stockCountListSchema.safeParse({ status: "UNKNOWN" }).success, false);
  assert.equal(rejectStockCountSchema.safeParse({ rejection_reason: "  " }).success, false);
  assert.equal(rejectStockCountSchema.safeParse({ rejection_reason: "Recount needed" }).success, true);
});
