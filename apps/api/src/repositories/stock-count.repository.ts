import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../config/database.js";
import { createAuditLog } from "../services/audit-log.service.js";
import { withTransaction } from "../utils/with-transaction.js";
import { getOutgoingInventoryCostIfAvailable, recordInventoryMovementCost } from "./inventory-valuation.repository.js";

export interface CountItemInput {
  product_variant_id: string;
  location_id: string;
  batch_id?: string | undefined;
  unit_id: string;
  counted_quantity: number;
  notes?: string | null | undefined;
}
export interface CreateCountInput {
  notes?: string | null | undefined;
  items: CountItemInput[];
}

// Materialize a zero balance to make absent keys lockable. This never changes
// stock and prevents concurrent first receipts from racing the snapshot/post.
async function lockBalance(client: PoolClient, item: { product_variant_id: string; location_id: string; batch_id: string | null }) {
  if (item.batch_id) {
    await client.query(`INSERT INTO inventory_balances (product_variant_id, location_id, batch_id)
      VALUES ($1,$2,$3) ON CONFLICT (product_variant_id,location_id,batch_id) WHERE batch_id IS NOT NULL DO NOTHING`,
      [item.product_variant_id, item.location_id, item.batch_id]);
  } else {
    await client.query(`INSERT INTO inventory_balances (product_variant_id, location_id, batch_id)
      VALUES ($1,$2,NULL) ON CONFLICT (product_variant_id,location_id) WHERE batch_id IS NULL DO NOTHING`,
      [item.product_variant_id, item.location_id]);
  }
  const result = await client.query<{ on_hand_quantity: string; movement_revision: string }>(
    `SELECT on_hand_quantity,movement_revision FROM inventory_balances
     WHERE product_variant_id=$1 AND location_id=$2 AND batch_id IS NOT DISTINCT FROM $3 FOR UPDATE`,
    [item.product_variant_id, item.location_id, item.batch_id],
  );
  return result.rows[0]!;
}

async function lockHeader(client: PoolClient, id: string) {
  const result = await client.query<{ status: string }>("SELECT status FROM stock_counts WHERE id=$1 FOR UPDATE", [id]);
  if (!result.rows[0]) throw new Error("COUNT_NOT_FOUND");
  return result.rows[0];
}

export async function create(input: CreateCountInput, user: string) {
  if (!input.items.length) throw new Error("COUNT_EMPTY");
  const id = await withTransaction(async client => {
    const header = await client.query<{ id: string }>(
      "INSERT INTO stock_counts (count_number, notes, created_by) VALUES ($1,$2,$3) RETURNING id",
      [`CNT-${randomUUID()}`, input.notes ?? null, user],
    );
    const countId = header.rows[0]!.id;
    const items = [...input.items].sort((a,b) =>
      a.product_variant_id.localeCompare(b.product_variant_id) ||
      a.location_id.localeCompare(b.location_id) ||
      (a.batch_id ?? "").localeCompare(b.batch_id ?? ""));
    for (const item of items) {
      const location = await client.query("SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE", [item.location_id]);
      if (!location.rowCount) throw new Error("COUNT_LOCATION_INVALID");
      const unit = await client.query<{ conversion_factor: string }>("SELECT conversion_factor FROM product_variant_units WHERE product_variant_id=$1 AND unit_id=$2", [item.product_variant_id,item.unit_id]);
      if (!unit.rows[0]) throw new Error("COUNT_UNIT_INVALID");
      const balance = await lockBalance(client, { ...item, batch_id: item.batch_id ?? null });
      await client.query(`INSERT INTO stock_count_items (stock_count_id,product_variant_id,location_id,batch_id,system_quantity,counted_quantity,unit_id,conversion_factor,notes,snapshot_revision,count_confirmed)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,TRUE)`, [countId,item.product_variant_id,item.location_id,item.batch_id ?? null,balance.on_hand_quantity,item.counted_quantity,item.unit_id,unit.rows[0].conversion_factor,item.notes ?? null,balance.movement_revision]);
    }
    await createAuditLog(client, {tableName:"stock_counts",recordId:countId,action:"CREATE",performedBy:user,newValues:{status:"DRAFT"}});
    return countId;
  });
  return get(id);
}

export async function get(id: string) {
  const header = await pool.query("SELECT * FROM stock_counts WHERE id=$1",[id]);
  if (!header.rows[0]) return null;
  const items = await pool.query(`SELECT i.*,p.name AS product_name,v.variant_name,v.sku_code,l.name AS location_name,b.batch_number
    FROM stock_count_items i JOIN product_variants v ON v.id=i.product_variant_id JOIN products p ON p.id=v.product_id
    JOIN inventory_locations l ON l.id=i.location_id LEFT JOIN inventory_batches b ON b.id=i.batch_id
    WHERE i.stock_count_id=$1 ORDER BY i.created_at,i.id`,[id]);
  return {...header.rows[0],items:items.rows};
}

export async function list(status: string | undefined, page: number, limit: number) {
  const params: unknown[] = status ? [status] : [];
  const where = status ? "WHERE status=$1" : "";
  const count = await pool.query<{total:number}>(`SELECT COUNT(*)::int AS total FROM stock_counts ${where}`,params);
  const rows = await pool.query(`SELECT * FROM stock_counts ${where} ORDER BY created_at DESC,id DESC LIMIT $${params.length+1} OFFSET $${params.length+2}`,[...params,limit,(page-1)*limit]);
  return {data:rows.rows,total:count.rows[0]?.total ?? 0};
}

export async function transition(id: string, action: "start"|"submit"|"approve"|"reject"|"cancel", user: string, reason?: string) {
  const allowed = { start:["DRAFT","IN_PROGRESS","REJECTED","APPROVED"], submit:["IN_PROGRESS"], approve:["SUBMITTED"], reject:["SUBMITTED"], cancel:["DRAFT","IN_PROGRESS","REJECTED"] } as const;
  const updates = {
    start:"status='IN_PROGRESS',started_by=$2,started_at=NOW()",
    submit:"status='SUBMITTED',submitted_by=$2,submitted_at=NOW()",
    approve:"status='APPROVED',approved_by=$2,approved_at=NOW()",
    reject:"status='REJECTED',rejected_by=$2,rejected_at=NOW(),rejection_reason=$3",
    cancel:"status='CANCELLED',cancelled_by=$2,cancelled_at=NOW()",
  } as const;
  await withTransaction(async client => {
    const header = await lockHeader(client,id);
    if (!(allowed[action] as readonly string[]).includes(header.status)) throw new Error("COUNT_INVALID_STATUS");
    if (action === "submit") {
      const count = await client.query<{total:number}>("SELECT COUNT(*)::int AS total FROM stock_count_items WHERE stock_count_id=$1",[id]);
      if (!count.rows[0]?.total) throw new Error("COUNT_EMPTY");
      const unconfirmed = await client.query("SELECT 1 FROM stock_count_items WHERE stock_count_id=$1 AND NOT count_confirmed LIMIT 1",[id]);
      if (unconfirmed.rowCount) throw new Error("COUNT_RECOUNT_REQUIRED");
    }
    await client.query(`UPDATE stock_counts SET ${updates[action]},updated_at=NOW() WHERE id=$1`, action === "reject" ? [id,user,reason] : [id,user]);
    if (action === "start") {
      const items = await client.query<{id:string;product_variant_id:string;location_id:string;batch_id:string|null}>("SELECT id,product_variant_id,location_id,batch_id FROM stock_count_items WHERE stock_count_id=$1 ORDER BY product_variant_id,location_id,batch_id NULLS FIRST,id",[id]);
      for (const item of items.rows) {
        const balance = await lockBalance(client,item);
        await client.query("UPDATE stock_count_items SET system_quantity=$2,snapshot_revision=$3,count_confirmed=FALSE,updated_at=NOW() WHERE id=$1",[item.id,balance.on_hand_quantity,balance.movement_revision]);
      }
    }
    await createAuditLog(client,{tableName:"stock_counts",recordId:id,action:"UPDATE",performedBy:user,oldValues:{status:header.status},newValues:{action}});
  });
  return get(id);
}

export async function updateItem(id: string, itemId: string, input: {counted_quantity:number;notes?:string|null|undefined}, user: string) {
  await withTransaction(async client => {
    const header = await lockHeader(client,id);
    if (!["DRAFT","IN_PROGRESS"].includes(header.status)) throw new Error("COUNT_INVALID_STATUS");
    const result = await client.query(`UPDATE stock_count_items SET counted_quantity=$3,count_confirmed=TRUE,notes=CASE WHEN $4 THEN $5 ELSE notes END,updated_at=NOW()
      WHERE stock_count_id=$1 AND id=$2 RETURNING id`,[id,itemId,input.counted_quantity,Object.hasOwn(input,"notes"),input.notes ?? null]);
    if (!result.rowCount) throw new Error("COUNT_ITEM_NOT_FOUND");
    await createAuditLog(client,{tableName:"stock_count_items",recordId:itemId,action:"UPDATE",performedBy:user,newValues:{counted_quantity:input.counted_quantity}});
  });
  return get(id);
}

export async function post(id: string, user: string) {
  await withTransaction(async client => {
    const header = await lockHeader(client,id);
    if (header.status !== "APPROVED") throw new Error("COUNT_INVALID_STATUS");
    const items = await client.query<{ id:string;product_variant_id:string;location_id:string;batch_id:string|null;system_quantity:string;snapshot_revision:string;count_confirmed:boolean;variance_quantity:string;unit_id:string;counted_quantity:string;conversion_factor:string;notes:string|null }>(
      "SELECT * FROM stock_count_items WHERE stock_count_id=$1 ORDER BY product_variant_id,location_id,batch_id NULLS FIRST,id",[id]);
    if (!items.rows.length) throw new Error("COUNT_EMPTY");
    for (const item of items.rows) {
      const current = await lockBalance(client,item);
      const equal = await client.query<{matches:boolean}>("SELECT $1::numeric = $2::numeric AND $3::bigint = $4::bigint AS matches",[current.on_hand_quantity,item.system_quantity,current.movement_revision,item.snapshot_revision]);
      if (!item.count_confirmed || !equal.rows[0]?.matches) throw new Error("COUNT_STALE");
    }
    for (const item of items.rows) {
      // Keep all stock arithmetic in PostgreSQL NUMERIC; zero variances have no movement.
      const outgoingCost = item.variance_quantity.startsWith("-")
        ? await getOutgoingInventoryCostIfAvailable(client, { productVariantId: item.product_variant_id, locationId: item.location_id, batchId: item.batch_id }, item.variance_quantity.slice(1))
        : null;
      const movement = await client.query<{id:string}>(`INSERT INTO stock_movements (product_variant_id,location_id,batch_id,movement_type,quantity_delta,reference_type,reference_id,notes,created_by)
        SELECT $1,$2,$3,'CORRECTION',$4::numeric,'STOCK_COUNT',$5,$6,$7 WHERE $4::numeric <> 0 RETURNING id`,
        [item.product_variant_id,item.location_id,item.batch_id,item.variance_quantity,id,item.notes,user]);
      if (outgoingCost && movement.rows[0]) await recordInventoryMovementCost(client, { stockMovementId: movement.rows[0].id, costDelta: outgoingCost.cost_delta });
    }
    await client.query("UPDATE stock_counts SET status='POSTED',posted_by=$2,posted_at=NOW(),updated_at=NOW() WHERE id=$1",[id,user]);
    await createAuditLog(client,{tableName:"stock_counts",recordId:id,action:"UPDATE",performedBy:user,oldValues:{status:"APPROVED"},newValues:{status:"POSTED"}});
  });
  return get(id);
}