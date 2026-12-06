import { test } from "node:test";
import assert from "node:assert/strict";
import { adjustmentInputSchema, rejectAdjustmentSchema } from "../src/validators/inventory-adjustment.validator.js";

const id = "7f73304c-21b7-410a-ab8d-0938adeff100";
const valid = () => ({ adjustment_reason: "Stock damaged", items:[{product_variant_id:id,location_id:id,unit_id:id,direction:"DECREASE",quantity:"1.00000001",reason:"Broken"}] });

test("accepts precise decimal adjustment quantities", () => {
  assert.equal(adjustmentInputSchema.safeParse(valid()).success,true);
  assert.equal(adjustmentInputSchema.safeParse({...valid(),items:[{...valid().items[0],quantity:"999999999999.99999999"}]}).success,true);
});
test("rejects invalid quantities, unknown fields and missing reasons", () => {
  for (const quantity of ["0","-1","1.000000001","1000000000000","NaN"]) assert.equal(adjustmentInputSchema.safeParse({...valid(),items:[{...valid().items[0],quantity}]}).success,false);
  assert.equal(adjustmentInputSchema.safeParse({...valid(),status:"APPROVED"}).success,false);
  assert.equal(adjustmentInputSchema.safeParse({...valid(),adjustment_reason:" "}).success,false);
  assert.equal(rejectAdjustmentSchema.safeParse({rejection_reason:" "}).success,false);
});
