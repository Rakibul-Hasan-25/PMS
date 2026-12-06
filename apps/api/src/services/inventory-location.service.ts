import { withTransaction } from "../utils/with-transaction.js";
import { pool } from "../config/database.js";
import { createAuditLog } from "./audit-log.service.js";
import type { PoolClient } from "pg";
import type { CreateLocationInput, UpdateLocationInput } from "../validators/inventory.validator.js";

export class LocationError extends Error {
  constructor(message: string, public readonly statusCode: number) { super(message); }
}
async function run<T>(callback: () => Promise<T>): Promise<T> {
  try { return await callback(); } catch (error) {
    if (error instanceof LocationError) throw error;
    const e = error as {code?: string};
    if (e.code === "23505") throw new LocationError("A location with this code or name already exists.",409);
    if (e.code === "23503" || e.code === "23514" || e.code === "22003") throw new LocationError("Invalid location data or location reference.",400);
    throw error;
  }
}
async function serialize(client: PoolClient) {
  await client.query("SELECT pg_advisory_xact_lock(20261205, 100)");
}
async function requireParent(client: PoolClient, parentId: string | null | undefined, id?: string) {
  if (!parentId) return;
  const parent = await client.query("SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE",[parentId]);
  if (!parent.rowCount) throw new LocationError("Parent location is inactive or unavailable.",400);
  if (id) {
    const cycle = await client.query(`WITH RECURSIVE ancestors AS (
      SELECT id,parent_id FROM inventory_locations WHERE id=$1
      UNION SELECT l.id,l.parent_id FROM inventory_locations l JOIN ancestors a ON l.id=a.parent_id
    ) SELECT 1 FROM ancestors WHERE id=$2`,[parentId,id]);
    if (cycle.rowCount) throw new LocationError("A location cannot be its own ancestor.",400);
  }
}
async function assertUnused(client: PoolClient, id: string) {
  const r = await client.query<{blocked:boolean}>(`SELECT
    EXISTS(SELECT 1 FROM inventory_locations WHERE parent_id=$1 AND deleted_at IS NULL)
    OR EXISTS(SELECT 1 FROM inventory_balances WHERE location_id=$1 AND (on_hand_quantity<>0 OR reserved_quantity<>0))
    OR EXISTS(SELECT 1 FROM inventory_serials WHERE current_location_id=$1 AND serial_status='AVAILABLE')
    OR EXISTS(SELECT 1 FROM stock_transfers WHERE (source_location_id=$1 OR destination_location_id=$1) AND status IN ('DRAFT','PENDING_APPROVAL','APPROVED','IN_TRANSIT'))
    OR EXISTS(SELECT 1 FROM inventory_adjustment_items i JOIN inventory_adjustments a ON a.id=i.adjustment_id WHERE i.location_id=$1 AND a.status IN ('DRAFT','PENDING_APPROVAL','APPROVED'))
    OR EXISTS(SELECT 1 FROM stock_count_items i JOIN stock_counts c ON c.id=i.stock_count_id WHERE i.location_id=$1 AND c.status IN ('DRAFT','IN_PROGRESS','SUBMITTED','APPROVED','REJECTED'))
    OR EXISTS(SELECT 1 FROM serial_stock_counts c WHERE c.location_id=$1 AND c.status IN ('DRAFT','IN_PROGRESS','SUBMITTED','APPROVED','REJECTED')) AS blocked`,[id]);
  if (r.rows[0]?.blocked) throw new LocationError("Location has stock, child locations, or an unfinished inventory operation.",409);
}
export async function create(input:CreateLocationInput,user:string) { return run(() => withTransaction(async client => {
  await serialize(client); await requireParent(client,input.parent_id);
  const result=await client.query(`INSERT INTO inventory_locations(parent_id,code,name,location_type,description,minimum_temperature,maximum_temperature) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[input.parent_id ?? null,input.code,input.name,input.location_type,input.description ?? null,input.minimum_temperature ?? null,input.maximum_temperature ?? null]);
  const row=result.rows[0]!; await createAuditLog(client,{tableName:"inventory_locations",recordId:row.id,action:"CREATE",performedBy:user,newValues:row}); return row;
})); }
export async function update(id:string,input:UpdateLocationInput,user:string) { return run(() => withTransaction(async client => {
  await serialize(client);
  const old=await client.query("SELECT * FROM inventory_locations WHERE id=$1 AND deleted_at IS NULL FOR UPDATE",[id]);
  if (!old.rowCount) return null;
  if (Object.hasOwn(input,"parent_id")) await requireParent(client,input.parent_id,id);
  const result=await client.query(`UPDATE inventory_locations SET parent_id=CASE WHEN $2 THEN $3 ELSE parent_id END,code=COALESCE($4,code),name=COALESCE($5,name),location_type=COALESCE($6,location_type),description=CASE WHEN $7 THEN $8 ELSE description END,minimum_temperature=CASE WHEN $9 THEN $10 ELSE minimum_temperature END,maximum_temperature=CASE WHEN $11 THEN $12 ELSE maximum_temperature END,updated_at=NOW() WHERE id=$1 RETURNING *`,[id,Object.hasOwn(input,"parent_id"),input.parent_id ?? null,input.code ?? null,input.name ?? null,input.location_type ?? null,Object.hasOwn(input,"description"),input.description ?? null,Object.hasOwn(input,"minimum_temperature"),input.minimum_temperature ?? null,Object.hasOwn(input,"maximum_temperature"),input.maximum_temperature ?? null]);
  const row=result.rows[0]!; await createAuditLog(client,{tableName:"inventory_locations",recordId:id,action:"UPDATE",performedBy:user,oldValues:old.rows[0],newValues:row}); return row;
})); }
export async function change(id:string,action:"activate"|"deactivate"|"archive"|"restore",user:string) { return run(() => withTransaction(async client => {
  await serialize(client);
  const previous=await client.query("SELECT * FROM inventory_locations WHERE id=$1 FOR UPDATE",[id]);
  const old=previous.rows[0];
  if (!old || (action === "restore" ? !old.deleted_at : !!old.deleted_at)) return null;
  if (action === "activate" || action === "restore") await requireParent(client,old.parent_id,id);
  if (action === "deactivate" || action === "archive") await assertUnused(client,id);
  const result=await client.query(`UPDATE inventory_locations SET is_active=$2,deleted_at=CASE WHEN $3='archive' THEN NOW() WHEN $3='restore' THEN NULL ELSE deleted_at END,updated_at=NOW() WHERE id=$1 RETURNING *`,[id,action === "activate" || action === "restore",action]);
  const row=result.rows[0]!; await createAuditLog(client,{tableName:"inventory_locations",recordId:id,action:action === "archive" ? "DELETE" : action === "restore" ? "RESTORE" : action === "activate" ? "ACTIVATE" : "DEACTIVATE",performedBy:user,oldValues:old,newValues:row}); return row;
})); }
export async function listArchived() { return run(async () => (await pool.query("SELECT * FROM inventory_locations WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,id")).rows); }
