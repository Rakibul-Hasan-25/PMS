import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";
import { createAuditLog } from "../services/audit-log.service.js";
import { getInventorySerialCost, recordInventoryMovementCost } from "./inventory-valuation.repository.js";
import type { SerialReconciliationInput } from "../validators/inventory-serial-reconciliation.validator.js";

export async function create(input: SerialReconciliationInput, user: string) {
  return withTransaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [input.idempotency_key]);
    const previous = await client.query<{id:string;inventory_serial_id:string;location_id:string;action:string;reason:string;notes:string|null}>("SELECT id,inventory_serial_id,location_id,action,reason,notes FROM inventory_serial_reconciliations WHERE idempotency_key=$1", [input.idempotency_key]);
    if (previous.rows[0]) {
      const row=previous.rows[0];
      if (row.inventory_serial_id!==input.inventory_serial_id || row.location_id!==input.location_id || row.action!==input.action || row.reason!==input.reason || row.notes!==(input.notes ?? null)) throw new Error("SERIAL_RECONCILIATION_KEY_CONFLICT");
      return {id:row.id,replayed:true};
    }
    const location=await client.query("SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE",[input.location_id]);
    if (!location.rowCount) throw new Error("SERIAL_RECONCILIATION_LOCATION_INVALID");
    const result=await client.query<{product_variant_id:string;current_location_id:string|null;serial_status:string}>("SELECT product_variant_id,current_location_id,serial_status FROM inventory_serials WHERE id=$1 FOR UPDATE",[input.inventory_serial_id]);
    const serial=result.rows[0];
    if(!serial) throw new Error("SERIAL_RECONCILIATION_SERIAL_NOT_FOUND");
    const status=input.action === "MARK_LOST" ? "LOST" : input.action === "MARK_DAMAGED" ? "DAMAGED" : "AVAILABLE";
    if(input.action === "RESTORE") {
      if(!["LOST","DAMAGED"].includes(serial.serial_status)) throw new Error("SERIAL_RECONCILIATION_INVALID_STATUS");
    } else if(serial.serial_status !== "AVAILABLE" || serial.current_location_id !== input.location_id) {
      throw new Error("SERIAL_RECONCILIATION_INVALID_STATUS");
    }
    const record=await client.query<{id:string}>(`INSERT INTO inventory_serial_reconciliations (idempotency_key,inventory_serial_id,product_variant_id,location_id,action,previous_status,resulting_status,reason,notes,performed_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,[input.idempotency_key,input.inventory_serial_id,serial.product_variant_id,input.location_id,input.action,serial.serial_status,status,input.reason,input.notes ?? null,user]);
    const id=record.rows[0]!.id;
    const movement=await client.query<{id:string}>(`INSERT INTO stock_movements (product_variant_id,location_id,movement_type,quantity_delta,reference_type,reference_id,notes,created_by) VALUES ($1,$2,$3,$4,'SERIAL_RECONCILIATION',$5,$6,$7) RETURNING id`,[serial.product_variant_id,input.location_id,input.action === "RESTORE" ? "ADJUSTMENT_IN" : input.action === "MARK_DAMAGED" ? "DAMAGE" : "ADJUSTMENT_OUT",input.action === "RESTORE" ? 1 : -1,id,input.reason,user]);
    const serialCost=await getInventorySerialCost(client,input.inventory_serial_id);
    if(serialCost?.valuation_available&&serialCost.acquisition_cost!==null)await recordInventoryMovementCost(client,{stockMovementId:movement.rows[0]!.id,costDelta:input.action === "RESTORE" ? serialCost.acquisition_cost : `-${serialCost.acquisition_cost}`});
    await client.query("UPDATE inventory_serials SET serial_status=$2,current_location_id=$3,updated_at=NOW() WHERE id=$1",[input.inventory_serial_id,status,input.action === "RESTORE" ? input.location_id : null]);
    await createAuditLog(client,{tableName:"inventory_serial_reconciliations",recordId:id,action:"CREATE",performedBy:user,permissionUsed:"inventory.adjustment.approve",newValues:{inventory_serial_id:input.inventory_serial_id,location_id:input.location_id,action:input.action,reason:input.reason}});
    return {id,replayed:false};
  });
}

export async function list(query:{inventory_serial_id?:string|undefined;location_id?:string|undefined;page:number;limit:number}) {
  const values:unknown[]=[]; const filters:string[]=[];
  if(query.inventory_serial_id){values.push(query.inventory_serial_id);filters.push(`r.inventory_serial_id=$${values.length}`);}
  if(query.location_id){values.push(query.location_id);filters.push(`r.location_id=$${values.length}`);}
  const where=filters.length ? `WHERE ${filters.join(" AND ")}` : "";
  const count=await pool.query<{total:number}>(`SELECT COUNT(*)::int AS total FROM inventory_serial_reconciliations r ${where}`,values);
  const result=await pool.query(`SELECT r.*,s.serial_number,p.name AS product_name,v.variant_name,v.sku_code,l.name AS location_name FROM inventory_serial_reconciliations r JOIN inventory_serials s ON s.id=r.inventory_serial_id JOIN product_variants v ON v.id=r.product_variant_id JOIN products p ON p.id=v.product_id JOIN inventory_locations l ON l.id=r.location_id ${where} ORDER BY r.created_at DESC,r.id DESC LIMIT $${values.length+1} OFFSET $${values.length+2}`,[...values,query.limit,(query.page-1)*query.limit]);
  return {data:result.rows,total:count.rows[0]?.total ?? 0};
}