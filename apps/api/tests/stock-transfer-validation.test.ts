import { test } from "node:test";
import assert from "node:assert/strict";
import { createTransferSchema, rejectTransferSchema } from "../src/validators/inventory.validator.js";

const source = "7f73304c-21b7-410a-ab8d-0938adeff100";
const destination = "7f73304c-21b7-410a-ab8d-0938adeff101";
const productVariant = "7f73304c-21b7-410a-ab8d-0938adeff102";
const unit = "7f73304c-21b7-410a-ab8d-0938adeff103";

function validTransfer() {
  return {
    source_location_id: source,
    destination_location_id: destination,
    items: [{ product_variant_id: productVariant, unit_id: unit, quantity: 2 }],
  };
}

test("accepts a valid transfer with multiple items", () => {
  const input = validTransfer();
  input.items.push({ product_variant_id: productVariant, unit_id: unit, quantity: 1 });
  assert.equal(createTransferSchema.safeParse(input).success, true);
});

test("requires distinct source and destination locations", () => {
  const input = validTransfer();
  input.destination_location_id = source;
  assert.equal(createTransferSchema.safeParse(input).success, false);
});

test("requires at least one item and a positive quantity", () => {
  assert.equal(createTransferSchema.safeParse({ ...validTransfer(), items: [] }).success, false);
  for (const quantity of [0, -1]) {
    const input = validTransfer();
    input.items[0]!.quantity = quantity;
    assert.equal(createTransferSchema.safeParse(input).success, false);
  }
});

test("rejects malformed identifiers and empty rejection reasons", () => {
  assert.equal(createTransferSchema.safeParse({ ...validTransfer(), source_location_id: "invalid" }).success, false);
  assert.equal(rejectTransferSchema.safeParse({ rejection_reason: "  " }).success, false);
  assert.equal(rejectTransferSchema.safeParse({ rejection_reason: "Damaged packaging" }).success, true);
});
