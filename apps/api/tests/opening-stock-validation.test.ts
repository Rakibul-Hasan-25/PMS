import { test } from "node:test";
import assert from "node:assert/strict";
import { openingStockSchema } from "../src/validators/inventory.validator.js";

const id = "7f73304c-21b7-410a-ab8d-0938adeff100";
const valid = {product_variant_id:id, location_id:id, unit_id:id, idempotency_key:id, quantity:"0.00000001"};

test("opening quantities retain decimal precision and normalize equivalent decimal strings", () => {
  const parsed = openingStockSchema.parse({...valid, quantity:"42.50000000"});
  assert.equal(parsed.quantity,"42.5");
  assert.equal(openingStockSchema.parse(valid).quantity,"0.00000001");
  for (const quantity of ["0", "-1", "1e-8", "0.000000001", "1000000000000", "NaN"]) {
    assert.equal(openingStockSchema.safeParse({...valid,quantity}).success,false);
  }
});

test("opening stock rejects conflicting batch details and duplicate serials", () => {
  assert.equal(openingStockSchema.safeParse({...valid,batch_id:id,batch:{batch_number:"lot"}}).success,false);
  assert.equal(openingStockSchema.safeParse({...valid,serial_numbers:["one", " ONE "]}).success,false);
  assert.equal(openingStockSchema.safeParse({...valid,serial_numbers:["one", "two"]}).success,true);
});

test("opening batches require valid ISO dates and nonempty batch number", () => {
  assert.equal(openingStockSchema.safeParse({...valid,batch:{batch_number:"A",expiry_date:"2027-12-31"}}).success,true);
  assert.equal(openingStockSchema.safeParse({...valid,batch:{batch_number:" ",expiry_date:"31-12-2027"}}).success,false);
});
