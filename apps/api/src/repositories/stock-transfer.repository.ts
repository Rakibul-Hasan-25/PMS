import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";
import { createAuditLog } from "../services/audit-log.service.js";
import { getInventorySerialCost, getOutgoingInventoryCostIfAvailable, recordInventoryMovementCost } from "./inventory-valuation.repository.js";
import type { CreateTransferInput } from "../validators/inventory.validator.js";

async function activeLocations(client: PoolClient, ids: string[]) {
  const result = await client.query("SELECT id FROM inventory_locations WHERE id = ANY($1::uuid[]) AND is_active AND deleted_at IS NULL ORDER BY id FOR SHARE", [ids]);
  if (result.rowCount !== 2) throw new Error("TRANSFER_LOCATION_INVALID");
}

export async function create(input: CreateTransferInput, user: string) {
  const id = await withTransaction(async (client) => {
    await activeLocations(client, [input.source_location_id, input.destination_location_id]);
    const serials = input.items.flatMap(item => item.inventory_serial_id ? [item.inventory_serial_id] : []);
    if (new Set(serials).size !== serials.length) throw new Error("TRANSFER_DUPLICATE_SERIAL");
    const header = await client.query<{id:string}>(`INSERT INTO stock_transfers (transfer_number, source_location_id, destination_location_id, reason, notes) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [`TRF-${randomUUID()}`, input.source_location_id, input.destination_location_id, input.reason ?? null, input.notes ?? null]);
    const transferId = header.rows[0]!.id;
    for (const [index, item] of input.items.entries()) {
      const unit = await client.query<{conversion_factor:string}>(`SELECT conversion_factor FROM product_variant_units WHERE product_variant_id=$1 AND unit_id=$2`, [item.product_variant_id, item.unit_id]);
      if (!unit.rows[0]) throw new Error("TRANSFER_UNIT_INVALID");
      await client.query(`INSERT INTO stock_transfer_items (transfer_id,line_number,product_variant_id,batch_id,inventory_serial_id,unit_id,quantity,conversion_factor,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [transferId,index+1,item.product_variant_id,item.batch_id ?? null,item.inventory_serial_id ?? null,item.unit_id,item.quantity,unit.rows[0].conversion_factor,item.notes ?? null]);
    }
    await createAuditLog(client, {tableName:"stock_transfers",recordId:transferId,action:"CREATE",performedBy:user,newValues:{status:"DRAFT"}});
    return transferId;
  });
  return get(id);
}

export async function get(id:string) {
  const header = await pool.query(`SELECT * FROM stock_transfers WHERE id=$1`, [id]);
  if (!header.rows[0]) return null;
  const items = await pool.query(`SELECT i.*, p.name AS product_name, v.variant_name, v.sku_code, s.serial_number, b.batch_number FROM stock_transfer_items i JOIN product_variants v ON v.id=i.product_variant_id JOIN products p ON p.id=v.product_id LEFT JOIN inventory_serials s ON s.id=i.inventory_serial_id LEFT JOIN inventory_batches b ON b.id=i.batch_id WHERE i.transfer_id=$1 ORDER BY i.line_number`, [id]);
  return {...header.rows[0],items:items.rows};
}

export async function list(status:string | undefined,page:number,limit:number) {
  const params: unknown[] = status ? [status] : [];
  const where = status ? "WHERE status=$1" : "";
  const count = await pool.query<{total:number}>(`SELECT COUNT(*)::int AS total FROM stock_transfers ${where}`,params);
  const rows = await pool.query(`SELECT * FROM stock_transfers ${where} ORDER BY created_at DESC, id DESC LIMIT $${params.length+1} OFFSET $${params.length+2}`, [...params,limit,(page-1)*limit]);
  return {data:rows.rows,total:count.rows[0]?.total ?? 0};
}

export async function transition(id:string, action:"submit"|"approve"|"reject"|"cancel", user:string, reason?:string) {
  if (action === "cancel") { await post(id,user,"cancel"); return id; }
  const changes = {submit:"status='PENDING_APPROVAL',requested_by=$2,requested_at=NOW()",approve:"status='APPROVED',approved_by=$2,approved_at=NOW()",reject:"status='REJECTED',rejected_by=$2,rejected_at=NOW(),rejection_reason=$3",cancel:"status='CANCELLED',cancelled_by=$2,cancelled_at=NOW()"} as const;
  const allowed = {submit:["DRAFT"],approve:["PENDING_APPROVAL"],reject:["PENDING_APPROVAL"],cancel:["DRAFT","PENDING_APPROVAL","APPROVED"]} as const;
  await withTransaction(async client => {
    const header = await client.query<{status:string}>("SELECT status FROM stock_transfers WHERE id=$1 FOR UPDATE",[id]);
    if (!header.rows[0]) throw new Error("TRANSFER_NOT_FOUND");
    if (!(allowed[action] as readonly string[]).includes(header.rows[0].status)) throw new Error("TRANSFER_INVALID_STATUS");
    await client.query(`UPDATE stock_transfers SET ${changes[action]},updated_at=NOW() WHERE id=$1`,action === "reject" ? [id,user,reason] : [id,user]);
    await createAuditLog(client,{tableName:"stock_transfers",recordId:id,action:"UPDATE",performedBy:user,oldValues:{status:header.rows[0].status},newValues:{action}});
  });
  return id;
}

async function post(id:string,user:string,stage:"dispatch"|"complete"|"cancel") {
  await withTransaction(async client => {
    const result = await client.query<{status:string;source_location_id:string;destination_location_id:string}>("SELECT status,source_location_id,destination_location_id FROM stock_transfers WHERE id=$1 FOR UPDATE",[id]);
    const header = result.rows[0];
    if (!header) throw new Error("TRANSFER_NOT_FOUND");
    // A successful retry returns the existing document without writing twice.
    if ((stage === "dispatch" && ["IN_TRANSIT", "COMPLETED"].includes(header.status)) ||
        (stage === "complete" && header.status === "COMPLETED") ||
        (stage === "cancel" && header.status === "CANCELLED")) return;
    if (stage === "cancel" && ["DRAFT", "PENDING_APPROVAL", "APPROVED"].includes(header.status)) {
      await client.query("UPDATE stock_transfers SET status='CANCELLED',cancelled_by=$2,cancelled_at=NOW(),updated_at=NOW() WHERE id=$1",[id,user]);
      await createAuditLog(client,{tableName:"stock_transfers",recordId:id,action:"UPDATE",performedBy:user,oldValues:{status:header.status},newValues:{status:"CANCELLED"}});
      return;
    }
    if (header.status !== (stage === "dispatch" ? "APPROVED" : "IN_TRANSIT")) throw new Error("TRANSFER_INVALID_STATUS");
    await activeLocations(client,[header.source_location_id,header.destination_location_id]);
    const rows = await client.query<{id:string;product_variant_id:string;batch_id:string|null;inventory_serial_id:string|null;unit_id:string;quantity:string;conversion_factor:string;base_quantity:string;notes:string|null}>(`SELECT * FROM stock_transfer_items WHERE transfer_id=$1 ORDER BY product_variant_id,batch_id NULLS FIRST,inventory_serial_id NULLS FIRST,id`,[id]);
    if (!rows.rows.length) throw new Error("TRANSFER_EMPTY");
    const serialIds = rows.rows.flatMap(item => item.inventory_serial_id ? [item.inventory_serial_id] : []);
    if (new Set(serialIds).size !== serialIds.length) throw new Error("TRANSFER_DUPLICATE_SERIAL");
    if (serialIds.length) {
      const serials = await client.query<{id:string;current_location_id:string|null;serial_status:string}>("SELECT id,current_location_id,serial_status FROM inventory_serials WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE",[serialIds]);
      if (serials.rows.length !== serialIds.length || serials.rows.some(s => s.serial_status !== "AVAILABLE" || s.current_location_id !== (stage === "dispatch" ? header.source_location_id : null))) throw new Error("TRANSFER_SERIAL_UNAVAILABLE");
    }
    for (const item of rows.rows) {
      let costDelta: string | null = null;
      if (stage === "dispatch" && item.inventory_serial_id) {
        const serialCost = await getInventorySerialCost(client, item.inventory_serial_id);
        if (serialCost?.valuation_available && serialCost.acquisition_cost !== null) costDelta = `-${serialCost.acquisition_cost}`;
      } else if (stage === "dispatch") {
        const outgoing = await getOutgoingInventoryCostIfAvailable(client, { productVariantId: item.product_variant_id, locationId: header.source_location_id, batchId: item.batch_id }, item.base_quantity);
        if (outgoing) costDelta = outgoing.cost_delta;
      } else {
        const outgoingCost = await client.query<{cost_delta:string}>(`SELECT c.cost_delta
          FROM stock_movements m JOIN inventory_movement_costs c ON c.stock_movement_id=m.id
          WHERE m.stock_transfer_item_id=$1 AND m.movement_type='TRANSFER_OUT'`, [item.id]);
        if (outgoingCost.rows[0]) {
          const reversed = await client.query<{cost_delta:string}>("SELECT (-$1::numeric)::text AS cost_delta", [outgoingCost.rows[0].cost_delta]);
          costDelta = reversed.rows[0]!.cost_delta;
        }
      }
      const movement = await client.query<{id:string}>(`INSERT INTO stock_movements (product_variant_id,location_id,batch_id,movement_type,quantity_delta,entered_quantity,unit_id,unit_conversion_factor,reference_type,reference_id,notes,created_by,stock_transfer_item_id) VALUES ($1,$2,$3,$4,CASE WHEN $4='TRANSFER_OUT' THEN -$5::numeric ELSE $5::numeric END,$6,$7,$8,'STOCK_TRANSFER',$9,$10,$11,$12) RETURNING id`,[item.product_variant_id,stage === "complete" ? header.destination_location_id : header.source_location_id,item.batch_id,stage === "dispatch" ? "TRANSFER_OUT" : "TRANSFER_IN",item.base_quantity,item.quantity,item.unit_id,item.conversion_factor,id,stage === "cancel" ? "Returned to source after transfer cancellation" : item.notes,user,item.id]);
      if (costDelta !== null) await recordInventoryMovementCost(client, { stockMovementId: movement.rows[0]!.id, costDelta });
    }
    if (serialIds.length) await client.query("UPDATE inventory_serials SET current_location_id=$2, updated_at=NOW() WHERE id=ANY($1::uuid[])",[serialIds,stage === "dispatch" ? null : stage === "complete" ? header.destination_location_id : header.source_location_id]);
    const newStatus = stage === "dispatch" ? "IN_TRANSIT" : stage === "complete" ? "COMPLETED" : "CANCELLED";
    await client.query(stage === "dispatch" ? "UPDATE stock_transfers SET status='IN_TRANSIT',dispatched_by=$2,dispatched_at=NOW(),updated_at=NOW() WHERE id=$1" : stage === "complete" ? "UPDATE stock_transfers SET status='COMPLETED',completed_by=$2,completed_at=NOW(),updated_at=NOW() WHERE id=$1" : "UPDATE stock_transfers SET status='CANCELLED',cancelled_by=$2,cancelled_at=NOW(),updated_at=NOW() WHERE id=$1",[id,user]);
    await createAuditLog(client,{tableName:"stock_transfers",recordId:id,action:"UPDATE",performedBy:user,oldValues:{status:header.status},newValues:{status:newStatus}});
  });
  return get(id);
}
export const dispatch = (id:string,user:string) => post(id,user,"dispatch");
export const complete = (id:string,user:string) => post(id,user,"complete");