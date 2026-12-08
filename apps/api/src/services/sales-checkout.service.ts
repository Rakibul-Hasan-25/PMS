import {randomUUID} from "node:crypto";
import type {z} from "zod";
import {checkoutSchema} from "../validators/sales.validator.js";
import {withTransaction} from "../utils/with-transaction.js";
import {getOutgoingInventoryCostIfAvailable,getInventorySerialCost,recordInventoryMovementCost} from "../repositories/inventory-valuation.repository.js";
import {createAuditLog} from "./audit-log.service.js";

type Checkout=z.infer<typeof checkoutSchema>;
export class CheckoutError extends Error {}

export async function checkoutSale(input:Checkout,userId:string){
  return withTransaction(async c=>{
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[input.idempotency_key]);
    const replay=await c.query<{sale_id:string;same:boolean}>("SELECT sale_id,request_payload=$2::jsonb AND created_by=$3 AS same FROM pos_checkout_commands WHERE idempotency_key=$1",[input.idempotency_key,JSON.stringify(input),userId]);
    if(replay.rows[0]){if(!replay.rows[0].same)throw new CheckoutError("This checkout key was already used for a different sale.");return {id:replay.rows[0].sale_id,replayed:true};}
    if(!(await c.query("SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE",[input.location_id])).rowCount)throw new CheckoutError("The selling location is unavailable.");
    if(input.customer_id&&!(await c.query("SELECT id FROM customers WHERE id=$1 AND is_active FOR UPDATE",[input.customer_id])).rowCount)throw new CheckoutError("The selected customer is unavailable.");
    if(input.credit_amount&&Number(input.credit_amount)>0){
      if(!input.customer_id)throw new CheckoutError("Select the customer whose store credit will be used.");
      const credit=await c.query<{valid:boolean}>("SELECT $2::numeric<=available_credit AS valid FROM customer_credit_balances WHERE customer_id=$1",[input.customer_id,input.credit_amount]);
      if(!credit.rows[0]?.valid)throw new CheckoutError("The customer does not have enough store credit.");
    }
    const saleId=randomUUID();
    await c.query("INSERT INTO sales(id,invoice_number,location_id,customer_id,created_by) VALUES($1,$2,$3,$4,$5)",[saleId,`SALE-${saleId.toUpperCase()}`,input.location_id,input.customer_id??null,userId]);
    const ordered=[...input.items].sort((a,b)=>a.product_variant_id.localeCompare(b.product_variant_id)||a.unit_id.localeCompare(b.unit_id));
    let line=0;
    for(const item of ordered){
      const v=await c.query<{tracking_policy:string;factor:string;unit_price:string;allows_fraction:boolean;base_allows_fraction:boolean;valid:boolean}>(`SELECT v.tracking_policy,vu.conversion_factor::text AS factor,round(sp.price_per_base_unit*vu.conversion_factor,4)::text AS unit_price,u.allows_fraction,bu.allows_fraction AS base_allows_fraction,
        ($3::numeric*vu.conversion_factor=trunc($3::numeric*vu.conversion_factor,8) AND $3::numeric*vu.conversion_factor<1000000000000) AS valid
        FROM product_variants v JOIN products p ON p.id=v.product_id JOIN product_variant_units vu ON vu.product_variant_id=v.id AND vu.unit_id=$2
        JOIN units u ON u.id=vu.unit_id JOIN units bu ON bu.id=v.base_unit_id JOIN product_variant_selling_prices sp ON sp.product_variant_id=v.id AND sp.base_unit_id=v.base_unit_id
        WHERE v.id=$1 AND v.is_active AND v.deleted_at IS NULL AND p.is_active AND p.deleted_at IS NULL AND vu.is_sale_unit AND u.is_active AND u.deleted_at IS NULL AND bu.is_active AND bu.deleted_at IS NULL FOR SHARE OF v,p,vu,u,bu,sp`,[item.product_variant_id,item.unit_id,item.quantity]);
      const row=v.rows[0];
      if(!row)throw new CheckoutError("A product, selling unit, or selling price is unavailable.");
      const check=await c.query<{valid:boolean;base_quantity:string}>(`SELECT ($1::numeric=$2::numeric AND $1::numeric>0 AND ($3::boolean OR $4::numeric=trunc($4::numeric)) AND ($5::boolean OR $4::numeric*$6::numeric=trunc($4::numeric*$6::numeric))) AS valid,($4::numeric*$6::numeric)::text AS base_quantity`,[row.unit_price,item.expected_unit_price,row.allows_fraction,item.quantity,row.base_allows_fraction,row.factor]);
      if(!row.valid||!check.rows[0]?.valid)throw new CheckoutError("A price changed or a quantity is invalid. Refresh the cart and try again.");
      const base=check.rows[0].base_quantity;
      if(row.tracking_policy==="SERIAL"&&(!(await c.query<{valid:boolean}>("SELECT $1::numeric=1 AND $2::numeric=1 AS valid",[item.quantity,row.factor])).rows[0]?.valid||item.serial_ids?.length!==1))throw new CheckoutError("Select one serial number for each serial-tracked item.");
      if(row.tracking_policy!=="SERIAL"&&item.serial_ids?.length)throw new CheckoutError("Serial numbers are not valid for this item.");
      const inserted=await c.query<{id:string}>("INSERT INTO sale_items(sale_id,line_number,product_variant_id,unit_id,quantity,conversion_factor,unit_price,product_name_snapshot,variant_name_snapshot,unit_name_snapshot) SELECT $1,$2,v.id,u.id,$5,$6,$7,p.name,v.variant_name,u.name FROM product_variants v JOIN products p ON p.id=v.product_id JOIN units u ON u.id=$4 WHERE v.id=$3 RETURNING id",[saleId,++line,item.product_variant_id,item.unit_id,item.quantity,row.factor,row.unit_price]);
      const saleItem=inserted.rows[0]!.id;
      let serialCost:string|null=null;
      if(row.tracking_policy==="SERIAL"){
        const serial=item.serial_ids![0]!;
        const found=await c.query("SELECT id FROM inventory_serials WHERE id=$1 AND product_variant_id=$2 AND current_location_id=$3 AND serial_status='AVAILABLE' FOR UPDATE",[serial,item.product_variant_id,input.location_id]);
        if(!found.rowCount)throw new CheckoutError("A selected serial number is no longer available.");
        await c.query("INSERT INTO sale_item_serials(sale_item_id,product_variant_id,inventory_serial_id) VALUES($1,$2,$3)",[saleItem,item.product_variant_id,serial]);
        const cost=await getInventorySerialCost(c,serial);if(cost?.valuation_available&&cost.acquisition_cost!==null)serialCost=`-${cost.acquisition_cost}`;
        await c.query("UPDATE inventory_serials SET serial_status='SOLD',current_location_id=NULL,updated_at=NOW() WHERE id=$1",[serial]);
      }
      const batches=await c.query<{batch_id:string|null;available_quantity:string}>(`SELECT b.batch_id,b.available_quantity::text FROM inventory_balances b LEFT JOIN inventory_batches ib ON ib.id=b.batch_id WHERE b.product_variant_id=$1 AND b.location_id=$2 AND b.available_quantity>0 AND (ib.expiry_date IS NULL OR ib.expiry_date >= (NOW() AT TIME ZONE 'Asia/Dhaka')::date) ORDER BY ib.expiry_date ASC NULLS LAST,b.id FOR UPDATE OF b`,[item.product_variant_id,input.location_id]);
      let remaining=base;
      for(const batch of batches.rows){
        const amounts=await c.query<{take:string;remaining:string}>("SELECT LEAST($1::numeric,$2::numeric)::text AS take,GREATEST($1::numeric-$2::numeric,0)::text AS remaining",[remaining,batch.available_quantity]);
        const take=amounts.rows[0]!.take;remaining=amounts.rows[0]!.remaining;
        const outgoing=row.tracking_policy==="SERIAL"?null:await getOutgoingInventoryCostIfAvailable(c,{productVariantId:item.product_variant_id,locationId:input.location_id,batchId:batch.batch_id},take);
        const movement=await c.query<{id:string}>("INSERT INTO stock_movements(product_variant_id,location_id,batch_id,movement_type,quantity_delta,reference_type,reference_id,created_by) VALUES($1,$2,$3,'SALE',-$4::numeric,'SALE',$5,$6) RETURNING id",[item.product_variant_id,input.location_id,batch.batch_id,take,saleId,userId]);
        const cost=serialCost??outgoing?.cost_delta;if(cost!==null&&cost!==undefined)await recordInventoryMovementCost(c,{stockMovementId:movement.rows[0]!.id,costDelta:cost});
        await c.query("INSERT INTO sale_item_allocations(sale_item_id,product_variant_id,batch_id,stock_movement_id,base_quantity) VALUES($1,$2,$3,$4,$5)",[saleItem,item.product_variant_id,batch.batch_id,movement.rows[0]!.id,take]);
        if(Number(remaining)===0)break;
      }
      if(Number(remaining)!==0)throw new CheckoutError("Insufficient unexpired stock at the selected location.");
    }
    const sums=await c.query<{subtotal:string;total:string;paid:string;cash:string;valid:boolean;credit_valid:boolean;has_due:boolean;valid_discount:boolean;change:string}>(`WITH t AS (SELECT COALESCE(sum(line_total),0) AS subtotal FROM sale_items WHERE sale_id=$1),p AS (SELECT COALESCE(sum((x->>'amount')::numeric),0)+$4::numeric AS paid,COALESCE(sum((x->>'amount')::numeric) FILTER (WHERE x->>'method'='CASH'),0) AS cash FROM jsonb_array_elements($2::jsonb) x) SELECT subtotal::text,(subtotal-$3::numeric)::text AS total,paid::text,cash::text,($3::numeric<=subtotal) AS valid_discount,($4::numeric<=subtotal-$3::numeric) AS credit_valid,(paid<subtotal-$3::numeric) AS has_due,(paid-(subtotal-$3::numeric)<=cash) AS valid,GREATEST(paid-(subtotal-$3::numeric),0)::text AS change FROM t,p`,[saleId,JSON.stringify(input.payments),input.discount_amount??"0",input.credit_amount??"0"]);
    const sumsRow=sums.rows[0]!;if(!sumsRow.valid_discount)throw new CheckoutError("Discount cannot exceed the sale subtotal.");if(!sumsRow.credit_valid)throw new CheckoutError("Store credit cannot exceed the sale total.");if(!sumsRow.valid)throw new CheckoutError("Change can only be given from cash.");if(sumsRow.has_due&&(!input.allow_due||!input.customer_id))throw new CheckoutError("An unpaid balance requires a registered customer and permission to sell on due.");
    for(const payment of input.payments)await c.query("INSERT INTO sale_payments(sale_id,payment_method,amount,payment_reference,received_by) VALUES($1,$2,$3,$4,$5)",[saleId,payment.method,payment.amount,payment.reference??null,userId]);
    if(input.customer_id&&input.credit_amount&&Number(input.credit_amount)>0){
      const entries=await c.query<{id:string;available:string}>(`SELECT e.id,(e.amount_delta-COALESCE((SELECT sum(amount) FROM customer_credit_applications WHERE credit_entry_id=e.id),0))::text AS available FROM customer_credit_entries e WHERE e.customer_id=$1 AND e.amount_delta>0 ORDER BY e.created_at,e.id FOR UPDATE`,[input.customer_id]);
      let remaining=input.credit_amount;
      for(const entry of entries.rows){const value=await c.query<{take:string;remaining:string}>("SELECT LEAST($1::numeric,GREATEST($2::numeric,0))::text AS take,GREATEST($1::numeric-$2::numeric,0)::text AS remaining",[remaining,entry.available]);const take=value.rows[0]!.take;if(Number(take)>0){const application=await c.query<{id:string}>("INSERT INTO customer_credit_applications(credit_entry_id,customer_id,sale_id,amount,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id",[entry.id,input.customer_id,saleId,take,userId]);await c.query("INSERT INTO sale_payments(sale_id,payment_method,amount,customer_credit_application_id,received_by) VALUES($1,'CUSTOMER_CREDIT',$2,$3,$4)",[saleId,take,application.rows[0]!.id,userId]);}remaining=value.rows[0]!.remaining;if(Number(remaining)===0)break;}
      if(Number(remaining)!==0)throw new CheckoutError("The customer credit could not be allocated safely.");
    }
    await c.query("UPDATE sales SET subtotal=$2,discount_amount=$3,grand_total=$4,amount_paid=$5,change_amount=$6,status='POSTED',posted_by=$7,posted_at=NOW() WHERE id=$1",[saleId,sumsRow.subtotal,input.discount_amount??"0",sumsRow.total,sumsRow.paid,sumsRow.change,userId]);
    await c.query("INSERT INTO pos_checkout_commands(idempotency_key,request_payload,created_by,sale_id) VALUES($1,$2,$3,$4)",[input.idempotency_key,JSON.stringify(input),userId,saleId]);
    await createAuditLog(c,{tableName:"sales",recordId:saleId,action:"CREATE",performedBy:userId,newValues:{status:"POSTED",location_id:input.location_id,grand_total:sumsRow.total}});
    return {id:saleId,replayed:false};
  });
}
