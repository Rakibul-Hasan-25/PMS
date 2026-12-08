import {test} from "node:test";
import assert from "node:assert/strict";
import {checkoutSchema} from "../src/validators/sales.validator.js";

const id="7f73304c-21b7-410a-ab8d-0938adeff100";
const request=(quantity:string,price:string,amount:string)=>({idempotency_key:id,location_id:id,discount_amount:"0.",items:[{product_variant_id:id,unit_id:id,quantity,expected_unit_price:price}],payments:[{method:"CASH",amount}]});
test("checkout normalizes decimal input without rounding",()=>{
  const parsed=checkoutSchema.parse(request("01.000000000","008.00000",".50"));
  assert.equal(parsed.items[0]?.quantity,"1");assert.equal(parsed.items[0]?.expected_unit_price,"8");assert.equal(parsed.payments[0]?.amount,"0.5");
  assert.equal(checkoutSchema.safeParse(request("1","8.00001","1")).success,false);
  assert.equal(checkoutSchema.safeParse(request("1.000000001","8","1")).success,false);
});
