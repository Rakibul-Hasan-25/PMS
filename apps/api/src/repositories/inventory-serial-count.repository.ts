import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";
import { createAuditLog } from "../services/audit-log.service.js";
import {
  getInventorySerialCost,
  recordInventoryMovementCost,
} from "./inventory-valuation.repository.js";
import type {
  CreateSerialCountInput,
  SerialCountItemInput,
} from "../validators/inventory-serial-count.validator.js";

type Header = { status: string; location_id: string };
async function lockHeader(c: PoolClient, id: string) {
  const r = await c.query<Header>(
    "SELECT status,location_id FROM serial_stock_counts WHERE id=$1 FOR UPDATE",
    [id],
  );
  if (!r.rows[0]) throw new Error("SERIAL_COUNT_NOT_FOUND");
  return r.rows[0];
}
async function lockLocation(c: PoolClient, id: string) {
  const r = await c.query(
    "SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE",
    [id],
  );
  if (!r.rowCount) throw new Error("SERIAL_COUNT_LOCATION_INVALID");
}
async function lockBalance(c: PoolClient, variant: string, location: string) {
  await c.query(
    `INSERT INTO inventory_balances(product_variant_id,location_id,batch_id) VALUES ($1,$2,NULL) ON CONFLICT(product_variant_id,location_id) WHERE batch_id IS NULL DO NOTHING`,
    [variant, location],
  );
  const r = await c.query<{
    on_hand_quantity: string;
    movement_revision: string;
  }>(
    "SELECT on_hand_quantity,movement_revision FROM inventory_balances WHERE product_variant_id=$1 AND location_id=$2 AND batch_id IS NULL FOR UPDATE",
    [variant, location],
  );
  return r.rows[0]!;
}
async function audit(
  c: PoolClient,
  id: string,
  user: string,
  oldStatus: string | null,
  newStatus: string,
) {
  await createAuditLog(c, {
    tableName: "serial_stock_counts",
    recordId: id,
    action: oldStatus ? "UPDATE" : "CREATE",
    performedBy: user,
    oldValues: oldStatus ? { status: oldStatus } : null,
    newValues: { status: newStatus },
  });
}
export async function create(input: CreateSerialCountInput, user: string) {
  const id = await withTransaction(async (c) => {
    await lockLocation(c, input.location_id);
    const variants = [...input.product_variant_ids].sort();
    for (const variant of variants) {
      const v = await c.query(
        "SELECT v.id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=$1 AND v.tracking_policy='SERIAL' AND v.is_active AND v.deleted_at IS NULL AND p.is_active AND p.deleted_at IS NULL FOR SHARE OF v,p",
        [variant],
      );
      if (!v.rowCount) throw new Error("SERIAL_COUNT_VARIANT_INVALID");
    }
    const h = await c.query<{ id: string }>(
      "INSERT INTO serial_stock_counts(count_number,location_id,notes,created_by,updated_by) VALUES($1,$2,$3,$4,$4) RETURNING id",
      [`SCNT-${randomUUID()}`, input.location_id, input.notes ?? null, user],
    );
    const id = h.rows[0]!.id;
    for (const variant of variants)
      await c.query(
        "INSERT INTO serial_stock_count_variants(count_id,product_variant_id) VALUES($1,$2)",
        [id, variant],
      );
    await audit(c, id, user, null, "DRAFT");
    return id;
  });
  return get(id);
}
export async function get(id: string) {
  const h = await pool.query("SELECT * FROM serial_stock_counts WHERE id=$1", [
    id,
  ]);
  if (!h.rows[0]) return null;
  const variants = await pool.query(
    "SELECT * FROM serial_stock_count_variants WHERE count_id=$1 ORDER BY product_variant_id",
    [id],
  );
  const items = await pool.query(
    `SELECT i.*,s.serial_number,v.sku_code,v.variant_name,p.name AS product_name FROM serial_stock_count_items i JOIN inventory_serials s ON s.id=i.inventory_serial_id JOIN product_variants v ON v.id=i.product_variant_id JOIN products p ON p.id=v.product_id WHERE i.count_id=$1 ORDER BY v.sku_code,s.serial_number,i.id`,
    [id],
  );
  return { ...h.rows[0], variants: variants.rows, items: items.rows };
}
export async function list(
  status: string | undefined,
  page: number,
  limit: number,
) {
  const args: unknown[] = status ? [status] : [];
  const where = status ? "WHERE status=$1" : "";
  const count = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM serial_stock_counts ${where}`,
    args,
  );
  const rows = await pool.query(
    `SELECT * FROM serial_stock_counts ${where} ORDER BY created_at DESC,id DESC LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
    [...args, limit, (page - 1) * limit],
  );
  return { data: rows.rows, total: count.rows[0]?.total ?? 0 };
}
export async function start(id: string, user: string) {
  await withTransaction(async (c) => {
    const h = await lockHeader(c, id);
    if (!["DRAFT", "IN_PROGRESS", "REJECTED", "APPROVED"].includes(h.status))
      throw new Error("SERIAL_COUNT_INVALID_STATUS");
    await lockLocation(c, h.location_id);
    await c.query(
      "UPDATE serial_stock_counts SET status='IN_PROGRESS',updated_by=$2,updated_at=NOW(),rejection_reason=NULL WHERE id=$1",
      [id, user],
    );
    await c.query("DELETE FROM serial_stock_count_items WHERE count_id=$1", [
      id,
    ]);
    const variants = await c.query<{ product_variant_id: string }>(
      "SELECT product_variant_id FROM serial_stock_count_variants WHERE count_id=$1 ORDER BY product_variant_id",
      [id],
    );
    if (!variants.rowCount) throw new Error("SERIAL_COUNT_EMPTY");
    for (const v of variants.rows) {
      const balance = await lockBalance(c, v.product_variant_id, h.location_id);
      const serials = await c.query<{ id: string }>(
        "SELECT id FROM inventory_serials WHERE product_variant_id=$1 AND current_location_id=$2 AND serial_status='AVAILABLE' ORDER BY id FOR UPDATE",
        [v.product_variant_id, h.location_id],
      );
      const matches = await c.query<{ ok: boolean }>(
        "SELECT $1::numeric=$2::numeric AS ok",
        [balance.on_hand_quantity, serials.rows.length],
      );
      if (!matches.rows[0]?.ok)
        throw new Error("SERIAL_COUNT_BALANCE_MISMATCH");
      await c.query(
        "UPDATE serial_stock_count_variants SET snapshot_revision=$3 WHERE count_id=$1 AND product_variant_id=$2",
        [id, v.product_variant_id, balance.movement_revision],
      );
      for (const serial of serials.rows)
        await c.query(
          "INSERT INTO serial_stock_count_items(count_id,product_variant_id,inventory_serial_id) VALUES($1,$2,$3)",
          [id, v.product_variant_id, serial.id],
        );
    }
    await audit(c, id, user, h.status, "IN_PROGRESS");
  });
  return get(id);
}
export async function observe(
  id: string,
  itemId: string,
  input: SerialCountItemInput,
  user: string,
) {
  await withTransaction(async (c) => {
    const h = await lockHeader(c, id);
    if (h.status !== "IN_PROGRESS")
      throw new Error("SERIAL_COUNT_INVALID_STATUS");
    const r = await c.query(
      "UPDATE serial_stock_count_items SET observation=$3,reason=$4 WHERE count_id=$1 AND id=$2 RETURNING id",
      [id, itemId, input.observation, input.reason ?? null],
    );
    if (!r.rowCount) throw new Error("SERIAL_COUNT_ITEM_NOT_FOUND");
    await createAuditLog(c, {
      tableName: "serial_stock_count_items",
      recordId: itemId,
      action: "UPDATE",
      performedBy: user,
      newValues: {
        observation: input.observation,
        reason: input.reason ?? null,
      },
    });
  });
  return get(id);
}
export async function transition(
  id: string,
  action: "submit" | "approve" | "reject" | "cancel",
  user: string,
  reason?: string,
) {
  const allowed = {
    submit: ["IN_PROGRESS"],
    approve: ["SUBMITTED"],
    reject: ["SUBMITTED"],
    cancel: ["DRAFT", "IN_PROGRESS", "REJECTED"],
  } as const;
  const status = {
    submit: "SUBMITTED",
    approve: "APPROVED",
    reject: "REJECTED",
    cancel: "CANCELLED",
  } as const;
  await withTransaction(async (c) => {
    const h = await lockHeader(c, id);
    if (!(allowed[action] as readonly string[]).includes(h.status))
      throw new Error("SERIAL_COUNT_INVALID_STATUS");
    if (action === "submit") {
      const missing = await c.query(
        "SELECT 1 FROM serial_stock_count_items WHERE count_id=$1 AND observation IS NULL LIMIT 1",
        [id],
      );
      if (missing.rowCount) throw new Error("SERIAL_COUNT_UNCONFIRMED");
    }
    await c.query(
      "UPDATE serial_stock_counts SET status=$2,updated_by=$3,updated_at=NOW(),rejection_reason=$4 WHERE id=$1",
      [id, status[action], user, reason ?? null],
    );
    await audit(c, id, user, h.status, status[action]);
  });
  return get(id);
}
export async function post(id: string, user: string) {
  await withTransaction(async (c) => {
    const h = await lockHeader(c, id);
    if (h.status === "POSTED") return;
    if (h.status !== "APPROVED") throw new Error("SERIAL_COUNT_INVALID_STATUS");
    await lockLocation(c, h.location_id);
    const variants = await c.query<{
      product_variant_id: string;
      snapshot_revision: string;
    }>(
      "SELECT product_variant_id,snapshot_revision FROM serial_stock_count_variants WHERE count_id=$1 ORDER BY product_variant_id",
      [id],
    );
    if (!variants.rowCount) throw new Error("SERIAL_COUNT_EMPTY");
    for (const v of variants.rows) {
      const b = await lockBalance(c, v.product_variant_id, h.location_id);
      if (b.movement_revision !== v.snapshot_revision)
        throw new Error("SERIAL_COUNT_STALE");
    }
    const items = await c.query<{
      id: string;
      inventory_serial_id: string;
      product_variant_id: string;
      observation: string | null;
      reason: string | null;
    }>(
      "SELECT id,inventory_serial_id,product_variant_id,observation,reason FROM serial_stock_count_items WHERE count_id=$1 ORDER BY product_variant_id,inventory_serial_id",
      [id],
    );
    if (items.rows.some((i) => !i.observation))
      throw new Error("SERIAL_COUNT_UNCONFIRMED");
    for (const item of items.rows) {
      const s = await c.query(
        "SELECT id FROM inventory_serials WHERE id=$1 AND product_variant_id=$2 AND current_location_id=$3 AND serial_status='AVAILABLE' FOR UPDATE",
        [item.inventory_serial_id, item.product_variant_id, h.location_id],
      );
      if (!s.rowCount) throw new Error("SERIAL_COUNT_STALE");
    }
    for (const item of items.rows.filter((i) => i.observation === "MISSING")) {
      const movement = await c.query<{ id: string }>(
        "INSERT INTO stock_movements(product_variant_id,location_id,movement_type,quantity_delta,reference_type,reference_id,notes,created_by) VALUES($1,$2,'ADJUSTMENT_OUT',-1,'SERIAL_STOCK_COUNT',$3,$4,$5) RETURNING id",
        [item.product_variant_id, h.location_id, item.id, item.reason, user],
      );
      const serialCost = await getInventorySerialCost(
        c,
        item.inventory_serial_id,
      );
      if (
        serialCost?.valuation_available &&
        serialCost.acquisition_cost !== null
      )
        await recordInventoryMovementCost(c, {
          stockMovementId: movement.rows[0]!.id,
          costDelta: `-${serialCost.acquisition_cost}`,
        });
      await c.query(
        "UPDATE inventory_serials SET serial_status='LOST',current_location_id=NULL,updated_at=NOW() WHERE id=$1",
        [item.inventory_serial_id],
      );
    }
    await c.query(
      "UPDATE serial_stock_counts SET status='POSTED',updated_by=$2,updated_at=NOW() WHERE id=$1",
      [id, user],
    );
    await audit(c, id, user, h.status, "POSTED");
  });
  return get(id);
}
