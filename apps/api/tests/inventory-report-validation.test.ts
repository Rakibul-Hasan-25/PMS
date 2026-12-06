import { test } from "node:test";
import assert from "node:assert/strict";
import { movementReportSchema, inventoryCostReportSchema } from "../src/validators/inventory-report.validator.js";

test("movement report validates time ranges and serial filters", () => {
  const serial="29f18e52-5214-410e-b423-148e3fd2fc7a";
  assert.equal(movementReportSchema.safeParse({inventory_serial_id:serial,from:"2026-01-01T00:00:00Z",to:"2026-02-01T00:00:00Z"}).success,true);
  assert.equal(movementReportSchema.safeParse({inventory_serial_id:"bad"}).success,false);
  assert.equal(movementReportSchema.safeParse({from:"2026-02-01T00:00:00Z",to:"2026-01-01T00:00:00Z"}).success,false);
  assert.equal(movementReportSchema.safeParse({movement_type:"BAD"}).success,false);
});
test("cost report bounds pagination and identifiers", () => {
  assert.equal(inventoryCostReportSchema.safeParse({page:"1",limit:"100"}).success,true);
  assert.equal(inventoryCostReportSchema.safeParse({limit:"101"}).success,false);
  assert.equal(inventoryCostReportSchema.safeParse({location_id:"invalid"}).success,false);
});
