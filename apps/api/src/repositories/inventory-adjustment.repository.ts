import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";
import { createAuditLog } from "../services/audit-log.service.js";
import { getOutgoingInventoryCostIfAvailable, recordInventoryMovementCost } from "./inventory-valuation.repository.js";
import type { AdjustmentInput } from "../validators/inventory-adjustment.validator.js";

async function lockHeader(client: PoolClient, id: string) {
  const result = await client.query<{status:string}>("SELECT status FROM inventory_adjustments WHERE id=$1 FOR UPDATE", [id]);
  if (!result.rows[0]) throw new Error("ADJUSTMENT_NOT_FOUND");
  return result.rows[0];
}

async function writeItems(client: PoolClient, id: string, input: AdjustmentInput) {
  for (const [index, item] of input.items.entries()) {
    const location = await client.query("SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE", [item.location_id]);
    if (!location.rowCount) throw new Error("ADJUSTMENT_LOCATION_INVALID");
    const unit = await client.query<{conversion_factor:string}>(`SELECT u.conversion_factor FROM product_variant_units u JOIN product_variants v ON v.id=u.product_variant_id JOIN products p ON p.id=v.product_id JOIN units un ON un.id=u.unit_id WHERE u.product_variant_id=$1 AND u.unit_id=$2 AND v.is_active AND v.deleted_at IS NULL AND p.is_active AND p.deleted_at IS NULL AND un.is_active AND un.deleted_at IS NULL FOR SHARE OF u,v,p,un`, [item.product_variant_id, item.unit_id]);
    if (!unit.rows[0]) throw new Error("ADJUSTMENT_UNIT_INVALID");
    await client.query(`INSERT INTO inventory_adjustment_items (adjustment_id,line_number,product_variant_id,location_id,batch_id,adjustment_direction,unit_id,quantity,conversion_factor,reason,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`, [id,index+1,item.product_variant_id,item.location_id,item.batch_id ?? null,item.direction,item.unit_id,item.quantity,unit.rows[0].conversion_factor,item.reason,item.notes ?? null]);
  }
}

export async function createAdjustment(input: AdjustmentInput, user: string) {
  const id = await withTransaction(async client => {
    const header = await client.query<{id:string}>(`INSERT INTO inventory_adjustments (adjustment_number,adjustment_reason,notes,created_by) VALUES ($1,$2,$3,$4) RETURNING id`, [`ADJ-${randomUUID()}`,input.adjustment_reason,input.notes ?? null,user]);
    const id = header.rows[0]!.id;
    await writeItems(client,id,input);
    await createAuditLog(client,{tableName:"inventory_adjustments",recordId:id,action:"CREATE",performedBy:user,newValues:{status:"DRAFT"}});
    return id;
  });
  return findAdjustment(id);
}

export async function replaceDraft(id: string, input: AdjustmentInput, user: string) {
  await withTransaction(async client => {
    const header = await lockHeader(client,id);
    if (header.status !== "DRAFT") throw new Error("ADJUSTMENT_INVALID_STATUS");
    await client.query("DELETE FROM inventory_adjustment_items WHERE adjustment_id=$1",[id]);
    await client.query("UPDATE inventory_adjustments SET adjustment_reason=$2,notes=$3,updated_at=NOW() WHERE id=$1",[id,input.adjustment_reason,input.notes ?? null]);
    await writeItems(client,id,input);
    await createAuditLog(client,{tableName:"inventory_adjustments",recordId:id,action:"UPDATE",performedBy:user,newValues:{status:"DRAFT",adjustment_reason:input.adjustment_reason}});
  });
  return findAdjustment(id);
}

export async function findAdjustment(id: string) {
  const header = await pool.query("SELECT * FROM inventory_adjustments WHERE id=$1",[id]);
  if (!header.rows[0]) return null;
  const items = await pool.query(`SELECT i.*,p.name AS product_name,pv.variant_name,pv.sku_code,l.name AS location_name,b.batch_number FROM inventory_adjustment_items i JOIN product_variants pv ON pv.id=i.product_variant_id JOIN products p ON p.id=pv.product_id JOIN inventory_locations l ON l.id=i.location_id LEFT JOIN inventory_batches b ON b.id=i.batch_id WHERE i.adjustment_id=$1 ORDER BY i.line_number`,[id]);
  return {...header.rows[0],items:items.rows};
}

export async function listAdjustments(status: string | undefined,page: number,limit: number) {
  const params: unknown[] = status ? [status] : []; const where = status ? "WHERE status=$1" : "";
  const count = await pool.query<{total:number}>(`SELECT COUNT(*)::int AS total FROM inventory_adjustments ${where}`,params);
  const rows = await pool.query(`SELECT * FROM inventory_adjustments ${where} ORDER BY created_at DESC,id DESC LIMIT $${params.length+1} OFFSET $${params.length+2}`,[...params,limit,(page-1)*limit]);
  return {data:rows.rows,total:count.rows[0]?.total ?? 0};
}

export async function transitionAdjustment(id: string, action: "submit"|"approve"|"reject"|"cancel", user: string, reason?: string) {
  const allowed = {submit:["DRAFT"],approve:["PENDING_APPROVAL"],reject:["PENDING_APPROVAL"],cancel:["DRAFT","PENDING_APPROVAL","APPROVED"]} as const;
  const changes = {submit:"status='PENDING_APPROVAL',submitted_by=$2,submitted_at=NOW()",approve:"status='APPROVED',approved_by=$2,approved_at=NOW()",reject:"status='REJECTED',rejected_by=$2,rejected_at=NOW(),rejection_reason=$3",cancel:"status='CANCELLED',cancelled_by=$2,cancelled_at=NOW()"} as const;
  await withTransaction(async client => {
    const header = await lockHeader(client,id);
    if (!(allowed[action] as readonly string[]).includes(header.status)) throw new Error("ADJUSTMENT_INVALID_STATUS");
    if (action === "submit") { const items = await client.query("SELECT 1 FROM inventory_adjustment_items WHERE adjustment_id=$1 LIMIT 1",[id]); if (!items.rowCount) throw new Error("ADJUSTMENT_EMPTY"); }
    await client.query(`UPDATE inventory_adjustments SET ${changes[action]},updated_at=NOW() WHERE id=$1`,action === "reject" ? [id,user,reason] : [id,user]);
    await createAuditLog(client,{tableName:"inventory_adjustments",recordId:id,action:"UPDATE",performedBy:user,oldValues:{status:header.status},newValues:{action}});
  });
  return findAdjustment(id);
}

export async function postAdjustment(id: string, user: string) {
  await withTransaction(async client => {
    const header = await lockHeader(client,id);
    if (header.status === "POSTED") return;
    if (header.status !== "APPROVED") throw new Error("ADJUSTMENT_INVALID_STATUS");
    const items = await client.query<{product_variant_id:string;location_id:string;batch_id:string|null;adjustment_direction:string;unit_id:string;quantity:string;conversion_factor:string;base_quantity:string;notes:string|null}>(`SELECT * FROM inventory_adjustment_items WHERE adjustment_id=$1 ORDER BY product_variant_id,location_id,batch_id NULLS FIRST,adjustment_direction DESC,line_number`,[id]);
    if (!items.rowCount) throw new Error("ADJUSTMENT_EMPTY");
    for (const item of items.rows) {
      const active = await client.query("SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE",[item.location_id]);
      if (!active.rowCount) throw new Error("ADJUSTMENT_LOCATION_INVALID");
      const outgoingCost = item.adjustment_direction === "DECREASE"
        ? await getOutgoingInventoryCostIfAvailable(client, { productVariantId: item.product_variant_id, locationId: item.location_id, batchId: item.batch_id }, item.base_quantity)
        : null;
      const movement = await client.query<{id:string}>(`INSERT INTO stock_movements (product_variant_id,location_id,batch_id,movement_type,quantity_delta,entered_quantity,unit_id,unit_conversion_factor,reference_type,reference_id,notes,created_by) VALUES ($1,$2,$3,$4,CASE WHEN $4='ADJUSTMENT_IN' THEN $5::numeric ELSE -$5::numeric END,$6,$7,$8,'INVENTORY_ADJUSTMENT',$9,$10,$11) RETURNING id`, [item.product_variant_id,item.location_id,item.batch_id,item.adjustment_direction === "INCREASE" ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",item.base_quantity,item.quantity,item.unit_id,item.conversion_factor,id,item.notes,user]);
      if (outgoingCost) await recordInventoryMovementCost(client, { stockMovementId: movement.rows[0]!.id, costDelta: outgoingCost.cost_delta });
    }
    await client.query("UPDATE inventory_adjustments SET status='POSTED',posted_by=$2,posted_at=NOW(),updated_at=NOW() WHERE id=$1",[id,user]);
    await createAuditLog(client,{tableName:"inventory_adjustments",recordId:id,action:"UPDATE",performedBy:user,oldValues:{status:"APPROVED"},newValues:{status:"POSTED"}});
  });
  return findAdjustment(id);
}