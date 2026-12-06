import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";
import { createAuditLog } from "../services/audit-log.service.js";
import type { ReorderListQuery, UpsertReorderInput } from "../validators/inventory-reorder.validator.js";

export async function list(query: ReorderListQuery) {
  const params: unknown[] = [query.search];
  const filters = ["(p.name ILIKE '%' || $1 || '%' OR v.sku_code ILIKE '%' || $1 || '%' OR v.variant_name ILIKE '%' || $1 || '%')"];
  if (query.product_variant_id) { params.push(query.product_variant_id); filters.push(`r.product_variant_id=$${params.length}`); }
  if (query.location_id) { params.push(query.location_id); filters.push(`r.location_id=$${params.length}`); }
  const base = `FROM inventory_reorder_levels r JOIN product_variants v ON v.id=r.product_variant_id JOIN products p ON p.id=v.product_id JOIN inventory_locations l ON l.id=r.location_id WHERE ${filters.join(" AND ")}`;
  const count = await pool.query<{total:number}>(`SELECT COUNT(*)::int AS total ${base}`, params);
  const rows = await pool.query(`SELECT r.*, p.name AS product_name, v.variant_name, v.sku_code, v.base_unit_id, l.name AS location_name, COALESCE((SELECT SUM(b.available_quantity) FROM inventory_balances b WHERE b.product_variant_id=r.product_variant_id AND b.location_id=r.location_id),0)::text AS available_quantity ${base} ORDER BY p.name,v.variant_name,l.name,r.id LIMIT $${params.length+1} OFFSET $${params.length+2}`, [...params, query.limit, (query.page-1)*query.limit]);
  return {data:rows.rows,total:count.rows[0]?.total ?? 0};
}

export async function upsert(variantId:string, locationId:string, input:UpsertReorderInput, userId:string) {
  return withTransaction(async client => {
    const variant = await client.query(`SELECT v.id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=$1 AND v.is_active AND v.deleted_at IS NULL AND p.is_active AND p.deleted_at IS NULL AND v.base_unit_id IS NOT NULL FOR SHARE OF v,p`, [variantId]);
    const location = await client.query(`SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE`, [locationId]);
    if (!variant.rowCount) throw new Error("REORDER_VARIANT_INVALID");
    if (!location.rowCount) throw new Error("REORDER_LOCATION_INVALID");
    const result = await client.query(`INSERT INTO inventory_reorder_levels (product_variant_id,location_id,minimum_quantity,target_quantity) VALUES ($1,$2,$3,$4) ON CONFLICT (product_variant_id,location_id) DO UPDATE SET minimum_quantity=EXCLUDED.minimum_quantity,target_quantity=EXCLUDED.target_quantity,updated_at=NOW() RETURNING *`, [variantId,locationId,input.minimum_quantity,input.target_quantity ?? null]);
    const record = result.rows[0]!;
    await createAuditLog(client,{tableName:"inventory_reorder_levels",recordId:record.id,action:"UPDATE",performedBy:userId,permissionUsed:"inventory.location.manage",newValues:{product_variant_id:variantId,location_id:locationId,minimum_quantity:input.minimum_quantity,target_quantity:input.target_quantity ?? null}});
    return record;
  });
}

export async function remove(variantId:string,locationId:string,userId:string) {
  return withTransaction(async client => {
    const result = await client.query(`DELETE FROM inventory_reorder_levels WHERE product_variant_id=$1 AND location_id=$2 RETURNING *`, [variantId,locationId]);
    const record = result.rows[0];
    if (!record) return false;
    await createAuditLog(client,{tableName:"inventory_reorder_levels",recordId:record.id,action:"DELETE",performedBy:userId,permissionUsed:"inventory.location.manage",oldValues:record});
    return true;
  });
}
