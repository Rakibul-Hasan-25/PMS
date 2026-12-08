import type {z} from "zod";
import {withTransaction} from "../utils/with-transaction.js";
import {duePaymentSchema,duePaymentReversalSchema} from "../validators/sales.validator.js";
import {createAuditLog} from "./audit-log.service.js";

export class DuePaymentError extends Error {}
export async function collectDue(saleId:string,input:z.infer<typeof duePaymentSchema>,userId:string){
  return withTransaction(async c=>{
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[input.idempotency_key]);
    const replay=await c.query<{id:string;same:boolean}>("SELECT id,request_payload=$2::jsonb AND received_by=$3 AND sale_id=$4 AS same FROM sale_due_payments WHERE idempotency_key=$1",[input.idempotency_key,JSON.stringify(input),userId,saleId]);
    if(replay.rows[0]){if(!replay.rows[0].same)throw new DuePaymentError("This payment key was already used for a different payment.");return {id:replay.rows[0].id,replayed:true};}
    await c.query("SELECT id FROM sales WHERE id=$1 FOR UPDATE",[saleId]);
    const sale=await c.query<{customer_id:string|null;due:string}>(`SELECT s.customer_id,GREATEST(s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(dp.amount) FROM sale_due_payments dp WHERE dp.sale_id=s.id AND NOT EXISTS(SELECT 1 FROM sale_due_payment_reversals dr WHERE dr.payment_id=dp.id)),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0),0)::text AS due FROM sales s WHERE s.id=$1 AND s.status='POSTED'`,[saleId]);
    const row=sale.rows[0];if(!row?.customer_id)throw new DuePaymentError("A posted customer invoice is required.");
    const valid=await c.query<{valid:boolean}>("SELECT $1::numeric>0 AND $1::numeric<=$2::numeric AS valid",[input.amount,row.due]);
    if(!valid.rows[0]?.valid)throw new DuePaymentError("The payment exceeds the remaining balance or the balance is already settled.");
    if(input.cash_received!==undefined){const tender=await c.query<{valid:boolean}>("SELECT $1::numeric >= $2::numeric AS valid",[input.cash_received,input.amount]);if(!tender.rows[0]?.valid)throw new DuePaymentError("Cash received cannot be less than the amount applied to the due.");}
    const inserted=await c.query<{id:string}>("INSERT INTO sale_due_payments(sale_id,customer_id,payment_method,amount,payment_reference,idempotency_key,request_payload,received_by,cash_received,cash_change) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,CASE WHEN $9::numeric IS NULL THEN NULL ELSE $9::numeric-$4::numeric END) RETURNING id",[saleId,row.customer_id,input.method,input.amount,input.reference??null,input.idempotency_key,JSON.stringify(input),userId,input.cash_received??null]);
    await createAuditLog(c,{tableName:"sale_due_payments",recordId:inserted.rows[0]!.id,action:"CREATE",performedBy:userId,newValues:{sale_id:saleId,customer_id:row.customer_id,amount:input.amount,payment_method:input.method,cash_received:input.cash_received??null}});
    return {id:inserted.rows[0]!.id,replayed:false};
  });
}

export async function reverseDuePayment(saleId:string,paymentId:string,input:z.infer<typeof duePaymentReversalSchema>,userId:string){
  return withTransaction(async c=>{
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[input.idempotency_key]);
    const replay=await c.query<{id:string;same:boolean}>("SELECT r.id,r.request_payload=$2::jsonb AND r.created_by=$3 AND r.payment_id=$4 AND p.sale_id=$5 AS same FROM sale_due_payment_reversals r JOIN sale_due_payments p ON p.id=r.payment_id WHERE r.idempotency_key=$1",[input.idempotency_key,JSON.stringify(input),userId,paymentId,saleId]);
    if(replay.rows[0]){if(!replay.rows[0].same)throw new DuePaymentError("This correction key was already used for different details.");return {id:replay.rows[0].id,replayed:true};}
    await c.query("SELECT id FROM sales WHERE id=$1 FOR UPDATE",[saleId]);
    const payment=await c.query("SELECT id,amount,payment_method FROM sale_due_payments WHERE id=$1 AND sale_id=$2",[paymentId,saleId]);
    if(!payment.rowCount)throw new DuePaymentError("The payment was not found on this invoice.");
    if((await c.query("SELECT 1 FROM sale_due_payment_reversals WHERE payment_id=$1",[paymentId])).rowCount)throw new DuePaymentError("This payment has already been reversed.");
    if((await c.query("SELECT 1 FROM pos_sale_returns WHERE sale_id=$1 UNION ALL SELECT 1 FROM sales_returns WHERE sale_id=$1 AND status='POSTED' LIMIT 1",[saleId])).rowCount)throw new DuePaymentError("This invoice has a return. Its payment correction needs manual review to protect customer credit.");
    const result=await c.query<{id:string}>("INSERT INTO sale_due_payment_reversals(payment_id,reason,idempotency_key,request_payload,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id",[paymentId,input.reason,input.idempotency_key,JSON.stringify(input),userId]);
    await createAuditLog(c,{tableName:"sale_due_payment_reversals",recordId:result.rows[0]!.id,action:"CREATE",performedBy:userId,newValues:{sale_id:saleId,payment_id:paymentId,reason:input.reason,original_payment:payment.rows[0]}});
    return {id:result.rows[0]!.id,replayed:false};
  });
}
