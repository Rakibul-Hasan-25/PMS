import type { PoolClient } from "pg";
import { pool } from "../config/database.js";
import type { CreateLocationInput, UpdateLocationInput } from "../validators/inventory.validator.js";

export type InventoryLocationRow = {
  id: string; parent_id: string | null; code: string; name: string; location_type: string;
  description: string | null; minimum_temperature: string | null; maximum_temperature: string | null;
  is_active: boolean; created_at: Date; updated_at: Date; deleted_at: Date | null;
};

const locationColumns = `id, parent_id, code, name, location_type, description,
  minimum_temperature, maximum_temperature, is_active, created_at, updated_at, deleted_at`;

export async function createLocation(input: CreateLocationInput): Promise<InventoryLocationRow> {
  const result = await pool.query<InventoryLocationRow>(
    `INSERT INTO inventory_locations (parent_id, code, name, location_type, description, minimum_temperature, maximum_temperature)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${locationColumns}`,
    [input.parent_id ?? null, input.code, input.name, input.location_type, input.description ?? null, input.minimum_temperature ?? null, input.maximum_temperature ?? null],
  );
  return result.rows[0]!;
}

export async function listLocations(search: string, status: "all" | "active" | "inactive", page: number, limit: number) {
  const offset = (page - 1) * limit;
  const activeClause = status === "all" ? "" : "AND is_active = $2";
  const params: Array<string | boolean | number> = status === "all" ? [search] : [search, status === "active"];
  const where = `deleted_at IS NULL AND (code ILIKE '%' || $1 || '%' OR name ILIKE '%' || $1 || '%') ${activeClause}`;
  const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM inventory_locations WHERE ${where}`, params);
  const rows = await pool.query<InventoryLocationRow>(`SELECT ${locationColumns} FROM inventory_locations WHERE ${where} ORDER BY name LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, limit, offset]);
  return { data: rows.rows, total: count.rows[0]?.total ?? 0 };
}

export async function findLocation(id: string) {
  const result = await pool.query<InventoryLocationRow>(`SELECT ${locationColumns} FROM inventory_locations WHERE id = $1 AND deleted_at IS NULL`, [id]);
  return result.rows[0] ?? null;
}

export async function updateLocation(id: string, input: UpdateLocationInput) {
  const result = await pool.query<InventoryLocationRow>(
    `UPDATE inventory_locations SET parent_id = CASE WHEN $2 THEN $3 ELSE parent_id END, code = COALESCE($4, code), name = COALESCE($5, name), location_type = COALESCE($6, location_type), description = CASE WHEN $7 THEN $8 ELSE description END, minimum_temperature = CASE WHEN $9 THEN $10 ELSE minimum_temperature END, maximum_temperature = CASE WHEN $11 THEN $12 ELSE maximum_temperature END, updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NULL RETURNING ${locationColumns}`,
    [id, Object.hasOwn(input, "parent_id"), input.parent_id ?? null, input.code ?? null, input.name ?? null, input.location_type ?? null, Object.hasOwn(input, "description"), input.description ?? null, Object.hasOwn(input, "minimum_temperature"), input.minimum_temperature ?? null, Object.hasOwn(input, "maximum_temperature"), input.maximum_temperature ?? null],
  );
  return result.rows[0] ?? null;
}

export async function setLocationActive(id: string, active: boolean) {
  const result = await pool.query<InventoryLocationRow>(`UPDATE inventory_locations SET is_active = $2, updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL AND is_active <> $2 RETURNING ${locationColumns}`, [id, active]);
  return result.rows[0] ?? null;
}

export async function archiveLocation(id: string) {
  const result = await pool.query<InventoryLocationRow>(`UPDATE inventory_locations SET deleted_at = NOW(), is_active = FALSE, updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM inventory_balances WHERE location_id = inventory_locations.id AND on_hand_quantity <> 0) RETURNING ${locationColumns}`, [id]);
  return result.rows[0] ?? null;
}

export async function listBalances(filters: { search: string; location_id?: string | undefined; product_variant_id?: string | undefined; batch_id?: string | undefined; low_stock_only: boolean; page: number; limit: number }) {
  const clauses = ["p.deleted_at IS NULL", "l.deleted_at IS NULL", "(p.name ILIKE '%' || $1 || '%' OR pv.sku_code ILIKE '%' || $1 || '%')"];
  const params: unknown[] = [filters.search];
  const add = (sql: string, value?: string) => { if (value) { params.push(value); clauses.push(sql.replace("?", `$${params.length}`)); } };
  add("b.location_id = ?", filters.location_id); add("b.product_variant_id = ?", filters.product_variant_id); add("b.batch_id = ?", filters.batch_id);
  if (filters.low_stock_only) clauses.push(`EXISTS (
    SELECT 1 FROM inventory_reorder_levels r
    WHERE r.product_variant_id = b.product_variant_id AND r.location_id = b.location_id
      AND (SELECT COALESCE(SUM(bb.available_quantity), 0) FROM inventory_balances bb
           LEFT JOIN inventory_batches batch ON batch.id = bb.batch_id
           WHERE bb.product_variant_id = r.product_variant_id AND bb.location_id = r.location_id
             AND (batch.expiry_date IS NULL OR batch.expiry_date >= CURRENT_DATE)) <= r.minimum_quantity
  )`);
  const where = clauses.join(" AND "); const offset = (filters.page - 1) * filters.limit;
  const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM inventory_balances b JOIN product_variants pv ON pv.id = b.product_variant_id JOIN products p ON p.id = pv.product_id JOIN inventory_locations l ON l.id = b.location_id WHERE ${where}`, params);
  const rows = await pool.query(`SELECT b.id, b.product_variant_id, p.name AS product_name, pv.variant_name, pv.sku_code, pv.tracking_policy, b.location_id, l.code AS location_code, l.name AS location_name, b.batch_id, ib.batch_number, ib.expiry_date, b.on_hand_quantity, b.reserved_quantity, b.available_quantity, b.updated_at FROM inventory_balances b JOIN product_variants pv ON pv.id = b.product_variant_id JOIN products p ON p.id = pv.product_id JOIN inventory_locations l ON l.id = b.location_id LEFT JOIN inventory_batches ib ON ib.id = b.batch_id WHERE ${where} ORDER BY p.name, pv.variant_name, l.name LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filters.limit, offset]);
  return { data: rows.rows, total: count.rows[0]?.total ?? 0 };
}

export async function listMovements(filters: { product_variant_id?: string | undefined; location_id?: string | undefined; batch_id?: string | undefined; movement_type?: string | undefined; page: number; limit: number }) {
  const clauses = ["TRUE"]; const params: unknown[] = [];
  const add = (column: string, value?: string) => { if (value) { params.push(value); clauses.push(`${column} = $${params.length}`); } };
  add("sm.product_variant_id", filters.product_variant_id); add("sm.location_id", filters.location_id); add("sm.batch_id", filters.batch_id); add("sm.movement_type", filters.movement_type);
  const where = clauses.join(" AND "); const offset = (filters.page - 1) * filters.limit;
  const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM stock_movements sm WHERE ${where}`, params);
  const rows = await pool.query(`SELECT sm.*, p.name AS product_name, pv.variant_name, pv.sku_code, l.name AS location_name, ib.batch_number, serial.serial_number FROM stock_movements sm JOIN product_variants pv ON pv.id = sm.product_variant_id JOIN products p ON p.id = pv.product_id JOIN inventory_locations l ON l.id = sm.location_id LEFT JOIN inventory_batches ib ON ib.id = sm.batch_id LEFT JOIN stock_transfer_items ti ON ti.id=sm.stock_transfer_item_id LEFT JOIN inventory_serials serial ON serial.id=ti.inventory_serial_id WHERE ${where} ORDER BY sm.moved_at DESC, sm.created_at DESC, sm.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filters.limit, offset]);
  return { data: rows.rows, total: count.rows[0]?.total ?? 0 };
}

export async function listBatches(filters: { product_variant_id?: string | undefined; expiry_before?: Date | undefined; expired_only: boolean; page: number; limit: number }) {
  const clauses = ["TRUE"]; const params: unknown[] = [];
  const add = (column: string, value: unknown) => { if (value != null) { params.push(value); clauses.push(`${column} = $${params.length}`); } };
  add("ib.product_variant_id", filters.product_variant_id);
  if (filters.expired_only) clauses.push("ib.expiry_date < CURRENT_DATE");
  else if (filters.expiry_before) { params.push(filters.expiry_before); clauses.push(`ib.expiry_date <= $${params.length}`); }
  const where = clauses.join(" AND "); const offset = (filters.page - 1) * filters.limit;
  const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM inventory_batches ib WHERE ${where}`, params);
  const rows = await pool.query(`SELECT ib.*, p.name AS product_name, pv.variant_name, pv.sku_code, COALESCE(SUM(b.on_hand_quantity), 0) AS on_hand_quantity FROM inventory_batches ib JOIN product_variants pv ON pv.id = ib.product_variant_id JOIN products p ON p.id = pv.product_id LEFT JOIN inventory_balances b ON b.batch_id = ib.id WHERE ${where} GROUP BY ib.id, p.name, pv.variant_name, pv.sku_code ORDER BY ib.expiry_date NULLS LAST, ib.batch_number LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filters.limit, offset]);
  return { data: rows.rows, total: count.rows[0]?.total ?? 0 };
}

export async function listSerials(filters: { product_variant_id?: string | undefined; location_id?: string | undefined; status?: string | undefined; search: string; page: number; limit: number }) {
  const clauses = ["s.serial_number ILIKE '%' || $1 || '%'"]; const params: unknown[] = [filters.search];
  const add = (column: string, value?: string) => { if (value) { params.push(value); clauses.push(`${column} = $${params.length}`); } };
  add("s.product_variant_id", filters.product_variant_id); add("s.current_location_id", filters.location_id); add("s.serial_status", filters.status);
  const where = clauses.join(" AND "); const offset = (filters.page - 1) * filters.limit;
  const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM inventory_serials s WHERE ${where}`, params);
  const rows = await pool.query(`SELECT s.*, p.name AS product_name, pv.variant_name, pv.sku_code, l.name AS location_name FROM inventory_serials s JOIN product_variants pv ON pv.id = s.product_variant_id JOIN products p ON p.id = pv.product_id LEFT JOIN inventory_locations l ON l.id = s.current_location_id WHERE ${where} ORDER BY s.serial_number LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filters.limit, offset]);
  return { data: rows.rows, total: count.rows[0]?.total ?? 0 };
}

export async function listLowStock(filters: { location_id?: string | undefined; page: number; limit: number }) {
  const params: unknown[] = [];
  const locationClause = filters.location_id ? (params.push(filters.location_id), `AND r.location_id = $${params.length}`) : "";
  const offset = (filters.page - 1) * filters.limit;
  const base = `FROM inventory_reorder_levels r
    JOIN product_variants pv ON pv.id = r.product_variant_id
    JOIN products p ON p.id = pv.product_id
    JOIN inventory_locations l ON l.id = r.location_id
    LEFT JOIN LATERAL (SELECT COALESCE(SUM(b.on_hand_quantity),0) AS on_hand_quantity,
      COALESCE(SUM(b.reserved_quantity),0) AS reserved_quantity,
      COALESCE(SUM(b.available_quantity),0) AS available_quantity,
      COALESCE(SUM(b.available_quantity) FILTER (WHERE ib.expiry_date IS NULL OR ib.expiry_date >= CURRENT_DATE),0) AS unexpired_available_quantity
      FROM inventory_balances b LEFT JOIN inventory_batches ib ON ib.id=b.batch_id
      WHERE b.product_variant_id = r.product_variant_id AND b.location_id = r.location_id) stock ON TRUE
    WHERE p.deleted_at IS NULL AND pv.deleted_at IS NULL AND l.deleted_at IS NULL
      AND p.is_active AND pv.is_active AND l.is_active
      AND stock.unexpired_available_quantity <= r.minimum_quantity ${locationClause}`;
  const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total ${base}`, params);
  const rows = await pool.query(`SELECT r.product_variant_id, p.name AS product_name, pv.variant_name, pv.sku_code,
    pv.base_unit_id, r.location_id, l.name AS location_name, r.minimum_quantity, r.target_quantity,
    stock.on_hand_quantity, stock.reserved_quantity, stock.available_quantity, stock.unexpired_available_quantity,
    CASE WHEN r.target_quantity IS NULL THEN NULL ELSE GREATEST(r.target_quantity - stock.unexpired_available_quantity,0) END AS suggested_quantity
    ${base} ORDER BY stock.unexpired_available_quantity - r.minimum_quantity, p.name, pv.id, l.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filters.limit, offset]);
  return { data: rows.rows, total: count.rows[0]?.total ?? 0 };
}

export async function listExpiryAlerts(filters: { days: number; location_id?: string | undefined; page: number; limit: number }) {
  const params: unknown[] = [filters.days];
  const locationClause = filters.location_id ? (params.push(filters.location_id), `AND b.location_id = $${params.length}`) : "";
  const offset = (filters.page - 1) * filters.limit;
  const base = `FROM inventory_balances b JOIN inventory_batches ib ON ib.id = b.batch_id JOIN product_variants pv ON pv.id = b.product_variant_id JOIN products p ON p.id = pv.product_id JOIN inventory_locations l ON l.id = b.location_id WHERE b.on_hand_quantity > 0 AND ib.expiry_date IS NOT NULL AND ib.expiry_date <= CURRENT_DATE + $1::integer ${locationClause}`;
  const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total ${base}`, params);
  const rows = await pool.query(`SELECT b.id, b.product_variant_id, p.name AS product_name, pv.variant_name, pv.sku_code, b.location_id, l.name AS location_name, ib.id AS batch_id, ib.batch_number, ib.expiry_date, b.on_hand_quantity, CASE WHEN ib.expiry_date < CURRENT_DATE THEN 'EXPIRED' ELSE 'EXPIRING' END AS alert_status, (ib.expiry_date - CURRENT_DATE) AS days_until_expiry ${base} ORDER BY ib.expiry_date, p.name LIMIT $${params.length + 1} OFFSET $${params.length + 2}`, [...params, filters.limit, offset]);
  return { data: rows.rows, total: count.rows[0]?.total ?? 0 };
}

export async function findVariantUnit(client: PoolClient, variantId: string, unitId: string) {
  const result = await client.query<{ conversion_factor: string }>(`SELECT conversion_factor FROM product_variant_units WHERE product_variant_id = $1 AND unit_id = $2`, [variantId, unitId]);
  return result.rows[0] ?? null;
}

export async function findActiveLocationForUpdate(client: PoolClient, locationId: string) {
  const result = await client.query(`SELECT id FROM inventory_locations WHERE id = $1 AND is_active = TRUE AND deleted_at IS NULL FOR KEY SHARE`, [locationId]);
  return result.rows[0] ?? null;
}

export async function insertMovement(client: PoolClient, input: { product_variant_id: string; location_id: string; batch_id?: string | undefined; quantity_delta: number; unit_id: string; entered_quantity: number; unit_conversion_factor: string; idempotency_key: string; notes?: string | null | undefined; created_by: string; movement_type: string; reference_type?: string | undefined; reference_id?: string | undefined }) {
  const result = await client.query(`INSERT INTO stock_movements (product_variant_id, location_id, batch_id, movement_type, quantity_delta, entered_quantity, unit_id, unit_conversion_factor, reference_type, reference_id, idempotency_key, notes, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`, [input.product_variant_id, input.location_id, input.batch_id ?? null, input.movement_type, input.quantity_delta, input.entered_quantity, input.unit_id, input.unit_conversion_factor, input.reference_type ?? null, input.reference_id ?? null, input.idempotency_key, input.notes ?? null, input.created_by]);
  return result.rows[0]!.id as string;
}

export async function findMovementByIdempotencyKey(client: PoolClient, key: string) {
  const result = await client.query(`SELECT id FROM stock_movements WHERE idempotency_key = $1`, [key]);
  return result.rows[0]?.id as string | undefined;
}
