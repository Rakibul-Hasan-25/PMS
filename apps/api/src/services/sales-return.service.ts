import {randomUUID} from "node:crypto";
import type {z} from "zod";
import {withTransaction} from "../utils/with-transaction.js";
import {returnSchema} from "../validators/sales.validator.js";
import {createAuditLog} from "./audit-log.service.js";
import {recordInventoryMovementCost} from "../repositories/inventory-valuation.repository.js";

type ReturnInput=z.infer<typeof returnSchema>;
export class ReturnError extends Error {}

export async function postSaleReturn(saleId:string,input:ReturnInput,userId:string){
  return withTransaction(async c=>{
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[input.idempotency_key]);
    const existing=await c.query<{id:string;same:boolean}>("SELECT id,request_payload=$2::jsonb AND created_by=$3 AND sale_id=$4 AS same FROM pos_sale_returns WHERE idempotency_key=$1",[input.idempotency_key,JSON.stringify(input),userId,saleId]);
    if(existing.rows[0]){if(!existing.rows[0].same)throw new ReturnError("This return request was already used with different details.");return {id:existing.rows[0].id,replayed:true};}
    await c.query("SELECT id FROM sales WHERE id=$1 FOR UPDATE",[saleId]);
    const sale=await c.query<{location_id:string;due:string}>(`SELECT s.location_id,GREATEST(s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(amount) FROM sale_due_payments WHERE sale_id=s.id),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0),0)::text AS due FROM sales s WHERE s.id=$1 AND s.status='POSTED'`,[saleId]);
    if(!sale.rowCount)throw new ReturnError("The original posted sale was not found.");
    // Legacy return entries are not allocation-linked; do not risk returning
    // their quantities or money a second time.
    if((await c.query("SELECT 1 FROM sales_returns WHERE sale_id=$1 AND status='POSTED' LIMIT 1",[saleId])).rowCount)throw new ReturnError("This invoice has a legacy return and needs manual review.");
    const returnId=randomUUID();
    await c.query("INSERT INTO pos_sale_returns(id,return_number,sale_id,idempotency_key,request_payload,settlement_method,refund_amount,reason,created_by) VALUES($1,$2,$3,$4,$5,$6,0,$7,$8)",[returnId,`RET-${returnId.toUpperCase()}`,saleId,input.idempotency_key,JSON.stringify(input),input.settlement_method,input.reason,userId]);
    for(const item of [...input.items].sort((a,b)=>a.sale_item_id.localeCompare(b.sale_item_id))){
      const original=await c.query<{product_variant_id:string;tracking_policy:string;base_quantity:string;net_value:string;previous_quantity:string;serial_id:string|null;allows_fraction:boolean}>(`WITH amounts AS (
        SELECT si.id,si.product_variant_id,si.base_quantity,pv.tracking_policy,bu.allows_fraction,
          CASE WHEN s.subtotal=0 THEN 0 ELSE round(s.grand_total*sum(si.line_total) OVER (ORDER BY si.line_number,si.id)/s.subtotal,4)-round(s.grand_total*(sum(si.line_total) OVER (ORDER BY si.line_number,si.id)-si.line_total)/s.subtotal,4) END AS net_value
        FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN product_variants pv ON pv.id=si.product_variant_id JOIN units bu ON bu.id=pv.base_unit_id WHERE si.sale_id=$1)
        SELECT a.product_variant_id,a.tracking_policy,a.allows_fraction,a.base_quantity::text,a.net_value::text,
          COALESCE((SELECT sum(base_quantity) FROM pos_sale_return_lines WHERE sale_item_id=a.id),0)::text AS previous_quantity,
          (SELECT inventory_serial_id FROM sale_item_serials WHERE sale_item_id=a.id LIMIT 1) AS serial_id FROM amounts a WHERE a.id=$2`,[saleId,item.sale_item_id]);
      const row=original.rows[0];if(!row)throw new ReturnError("A selected item does not belong to this invoice.");
      const requested=await c.query<{total:string;valid:boolean;refund:string}>(`WITH q AS (SELECT sum((v->>'base_quantity')::numeric) AS n,bool_and($6::boolean OR (v->>'base_quantity')::numeric=trunc((v->>'base_quantity')::numeric)) AS whole FROM jsonb_array_elements($1::jsonb) v) SELECT n::text AS total,(whole AND $2::numeric+n<=$3::numeric AND ($4::text<>'SERIAL' OR n=1)) AS valid,(round($5::numeric*($2::numeric+n)/$3::numeric,4)-round($5::numeric*$2::numeric/$3::numeric,4))::text AS refund FROM q`,[JSON.stringify(item.allocations),row.previous_quantity,row.base_quantity,row.tracking_policy,row.net_value,row.allows_fraction]);
      const requestedRow=requested.rows[0]!;if(!requestedRow.valid)throw new ReturnError("Return quantity exceeds the quantity sold or already returned.");
      const inserted=await c.query<{id:string}>("INSERT INTO pos_sale_return_lines(return_id,sale_item_id,quantity,base_quantity,refund_amount,disposition) VALUES($1,$2,$3,$3,$4,$5) RETURNING id",[returnId,item.sale_item_id,requestedRow.total,input.settlement_method==="NO_REFUND"?"0":requestedRow.refund,item.disposition]);
      for(const allocation of [...item.allocations].sort((a,b)=>a.allocation_id.localeCompare(b.allocation_id))){
        const allocated=await c.query<{batch_id:string|null;available:string;previous_quantity:string;cost_delta:string|null;original_quantity:string;expired:boolean}>(`SELECT a.batch_id,a.base_quantity::text AS original_quantity,COALESCE((SELECT sum(base_quantity) FROM pos_sale_return_allocations WHERE sale_allocation_id=a.id),0)::text AS previous_quantity,(a.base_quantity-COALESCE((SELECT sum(base_quantity) FROM pos_sale_return_allocations WHERE sale_allocation_id=a.id),0))::text AS available,mc.cost_delta::text,(b.expiry_date < (NOW() AT TIME ZONE 'Asia/Dhaka')::date) AS expired FROM sale_item_allocations a LEFT JOIN inventory_batches b ON b.id=a.batch_id LEFT JOIN inventory_movement_costs mc ON mc.stock_movement_id=a.stock_movement_id WHERE a.id=$1 AND a.sale_item_id=$2 FOR UPDATE OF a`,[allocation.allocation_id,item.sale_item_id]);
        const a=allocated.rows[0];if(!a||(await c.query<{ok:boolean}>("SELECT $1::numeric <= $2::numeric AS ok",[allocation.base_quantity,a.available])).rows[0]?.ok!==true)throw new ReturnError("The selected batch quantity exceeds what remains returnable.");
        if(item.disposition==="RESTOCK"&&a.expired)throw new ReturnError("Expired items cannot be returned to sellable stock.");
        let movementId:string|null=null;
        if(item.disposition==="RESTOCK"){
          const m=await c.query<{id:string}>("INSERT INTO stock_movements(product_variant_id,location_id,batch_id,movement_type,quantity_delta,reference_type,reference_id,created_by) VALUES($1,$2,$3,'SALE_RETURN',$4,'POS_SALE_RETURN',$5,$6) RETURNING id",[row.product_variant_id,sale.rows[0]!.location_id,a.batch_id,allocation.base_quantity,returnId,userId]);movementId=m.rows[0]!.id;
          if(a.cost_delta!==null){const cost=await c.query<{cost:string}>("SELECT (round(-$1::numeric*($2::numeric+$4::numeric)/$3::numeric,12)-round(-$1::numeric*$4::numeric/$3::numeric,12))::text AS cost",[a.cost_delta,allocation.base_quantity,a.original_quantity,a.previous_quantity]);await recordInventoryMovementCost(c,{stockMovementId:movementId,costDelta:cost.rows[0]!.cost});}
        }
        await c.query("INSERT INTO pos_sale_return_allocations(return_line_id,sale_allocation_id,base_quantity,stock_movement_id) VALUES($1,$2,$3,$4)",[inserted.rows[0]!.id,allocation.allocation_id,allocation.base_quantity,movementId]);
      }
      if(row.tracking_policy==="SERIAL"){
        if(!row.serial_id)throw new ReturnError("The sold serial number could not be found.");
        const updated=await c.query("UPDATE inventory_serials SET serial_status=$2,current_location_id=$3,updated_at=NOW() WHERE id=$1 AND serial_status='SOLD' AND current_location_id IS NULL RETURNING id",[row.serial_id,item.disposition==="RESTOCK"?"AVAILABLE":"DAMAGED",sale.rows[0]!.location_id]);
        if(!updated.rowCount)throw new ReturnError("The sold serial is no longer eligible for return.");
      }
    }
    const total=await c.query<{amount:string}>("SELECT COALESCE(sum(refund_amount),0)::text AS amount FROM pos_sale_return_lines WHERE return_id=$1",[returnId]);
    const settlement=await c.query<{cash:string;reduction:string}>("SELECT LEAST($1::numeric,$2::numeric)::text AS reduction,GREATEST($1::numeric-$2::numeric,0)::text AS cash",[total.rows[0]!.amount,sale.rows[0]!.due]);
    await c.query("UPDATE pos_sale_returns SET refund_amount=$2,due_reduction=$3 WHERE id=$1",[returnId,settlement.rows[0]!.cash,settlement.rows[0]!.reduction]);
    await createAuditLog(c,{tableName:"pos_sale_returns",recordId:returnId,action:"CREATE",performedBy:userId,newValues:{sale_id:saleId,refund_amount:settlement.rows[0]!.cash,due_reduction:settlement.rows[0]!.reduction,settlement_method:input.settlement_method}});
    return {id:returnId,replayed:false};
  });
}
