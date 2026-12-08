import type {z} from "zod";
import {withTransaction} from "../utils/with-transaction.js";
import {duePaymentSchema} from "../validators/sales.validator.js";
import {createAuditLog} from "./audit-log.service.js";

export class DuePaymentError extends Error {}
export async function collectDue(saleId:string,input:z.infer<typeof duePaymentSchema>,userId:string){
  return withTransaction(async c=>{
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[input.idempotency_key]);
    const replay=await c.query<{id:string;same:boolean}>("SELECT id,request_payload=$2::jsonb AND received_by=$3 AND sale_id=$4 AS same FROM sale_due_payments WHERE idempotency_key=$1",[input.idempotency_key,JSON.stringify(input),userId,saleId]);
    if(replay.rows[0]){if(!replay.rows[0].same)throw new DuePaymentError("This payment key was already used for a different payment.");return {id:replay.rows[0].id,replayed:true};}
    await c.query("SELECT id FROM sales WHERE id=$1 FOR UPDATE",[saleId]);
    const sale=await c.query<{customer_id:string|null;due:string}>(`SELECT s.customer_id,GREATEST(s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(amount) FROM sale_due_payments WHERE sale_id=s.id),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0),0)::text AS due FROM sales s WHERE s.id=$1 AND s.status='POSTED'`,[saleId]);
    const row=sale.rows[0];if(!row?.customer_id)throw new DuePaymentError("A posted customer invoice is required.");
    const valid=await c.query<{valid:boolean}>("SELECT $1::numeric>0 AND $1::numeric<=$2::numeric AS valid",[input.amount,row.due]);
    if(!valid.rows[0]?.valid)throw new DuePaymentError("The payment exceeds the remaining balance or the balance is already settled.");
    const inserted=await c.query<{id:string}>("INSERT INTO sale_due_payments(sale_id,customer_id,payment_method,amount,payment_reference,idempotency_key,request_payload,received_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",[saleId,row.customer_id,input.method,input.amount,input.reference??null,input.idempotency_key,JSON.stringify(input),userId]);
    await createAuditLog(c,{tableName:"sale_due_payments",recordId:inserted.rows[0]!.id,action:"CREATE",performedBy:userId,newValues:{sale_id:saleId,customer_id:row.customer_id,amount:input.amount,payment_method:input.method}});
    return {id:inserted.rows[0]!.id,replayed:false};
  });
}
