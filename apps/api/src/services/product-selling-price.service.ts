import type {PoolClient} from "pg";
import {createAuditLog} from "./audit-log.service.js";

/** Both prices and conversion factors are calculated in PostgreSQL decimal arithmetic. */
export async function setBaseSellingPrice(client:PoolClient,variantId:string,baseUnitId:string,basePrice:string,userId:string,source:string){
  const previous=await client.query("SELECT base_unit_id,price_per_base_unit::text FROM product_variant_selling_prices WHERE product_variant_id=$1 FOR UPDATE",[variantId]);
  await client.query(`INSERT INTO product_variant_selling_prices(product_variant_id,base_unit_id,price_per_base_unit,updated_by) VALUES($1,$2,$3,$4)
    ON CONFLICT(product_variant_id) DO UPDATE SET base_unit_id=EXCLUDED.base_unit_id,price_per_base_unit=EXCLUDED.price_per_base_unit,updated_by=EXCLUDED.updated_by,updated_at=NOW()`,[variantId,baseUnitId,basePrice,userId]);
  await createAuditLog(client,{tableName:"product_variant_selling_prices",recordId:variantId,action:previous.rowCount?"UPDATE":"CREATE",performedBy:userId,oldValues:previous.rows[0]??null,newValues:{base_unit_id:baseUnitId,price_per_base_unit:basePrice,source}});
}
