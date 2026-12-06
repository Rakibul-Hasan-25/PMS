import {test} from "node:test";
import assert from "node:assert/strict";
import {createSerialCountSchema,serialCountItemSchema,serialCountRejectSchema} from "../src/validators/inventory-serial-count.validator.js";
const id="7f73304c-21b7-410a-ab8d-0938adeff100";
test("serial counts require unique serial-tracked variant identifiers",()=>{assert.equal(createSerialCountSchema.safeParse({location_id:id,product_variant_ids:[id]}).success,true);assert.equal(createSerialCountSchema.safeParse({location_id:id,product_variant_ids:[id,id]}).success,false);assert.equal(createSerialCountSchema.safeParse({location_id:id,product_variant_ids:[]}).success,false);});
test("missing serial observations require a reason",()=>{assert.equal(serialCountItemSchema.safeParse({observation:"MISSING",reason:"not found"}).success,true);assert.equal(serialCountItemSchema.safeParse({observation:"MISSING",reason:" "}).success,false);assert.equal(serialCountItemSchema.safeParse({observation:"PRESENT"}).success,true);});
test("serial counts reject forged status or stock amounts",()=>{assert.equal(createSerialCountSchema.safeParse({location_id:id,product_variant_ids:[id],status:"APPROVED"}).success,false);assert.equal(serialCountItemSchema.safeParse({observation:"PRESENT",quantity:5}).success,false);assert.equal(serialCountRejectSchema.safeParse({reason:" "}).success,false);});
