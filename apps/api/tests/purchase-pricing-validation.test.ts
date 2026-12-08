import { test } from "node:test";
import assert from "node:assert/strict";
import { purchaseSchema } from "../src/validators/purchase.validator.js";

const id="7f73304c-21b7-410a-ab8d-0938adeff100";
const item={product_variant_id:id,unit_id:id,quantity:"1",unit_cost:"10"};
const purchase=(sellingPrice?:unknown)=>({supplier_id:id,location_id:id,items:[{...item,...(sellingPrice===undefined?{}:{selling_price:sellingPrice})}]});

test("purchase selling price requires a positive decimal with up to four places",()=>{
  for(const value of ["0.0001","15.2500"]) assert.equal(purchaseSchema.safeParse(purchase(value)).success,true);
  for(const value of [undefined,null,"0","-1","1.00001","1e3",""]) assert.equal(purchaseSchema.safeParse(purchase(value)).success,false);
});
