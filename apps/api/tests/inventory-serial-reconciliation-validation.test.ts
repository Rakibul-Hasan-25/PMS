import {test} from "node:test";
import assert from "node:assert/strict";
import {serialReconciliationSchema} from "../src/validators/inventory-serial-reconciliation.validator.js";
const id="7f73304c-21b7-410a-ab8d-0938adeff100";
const valid={inventory_serial_id:id,location_id:id,action:"MARK_DAMAGED",reason:"Broken",idempotency_key:id};
test("accepts supported serial reconciliation actions",()=>{for(const action of ["MARK_LOST","MARK_DAMAGED","RESTORE"]) assert.equal(serialReconciliationSchema.safeParse({...valid,action}).success,true);});
test("requires a reason and a valid idempotency key",()=>{assert.equal(serialReconciliationSchema.safeParse({...valid,reason:" "}).success,false);assert.equal(serialReconciliationSchema.safeParse({...valid,idempotency_key:"invalid"}).success,false);});
test("rejects forged stock values and unsupported actions",()=>{assert.equal(serialReconciliationSchema.safeParse({...valid,quantity:3}).success,false);assert.equal(serialReconciliationSchema.safeParse({...valid,action:"SOLD"}).success,false);});
