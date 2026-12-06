import { withTransaction } from "../utils/with-transaction.js";
import { createAuditLog } from "./audit-log.service.js";
import * as repository from "../repositories/inventory.repository.js";
import type { CreateLocationInput, OpeningStockInput, UpdateLocationInput } from "../validators/inventory.validator.js";

export class InventoryServiceError extends Error {
  constructor(message: string, public readonly statusCode: number) {
    super(message);
    this.name = "InventoryServiceError";
  }
}

function translate(error: unknown): never {
  if (error instanceof InventoryServiceError) throw error;
  const databaseError = error as { code?: string; constraint?: string; message?: string };
  if (databaseError.code === "23505") throw new InventoryServiceError("A record with one of these values already exists.", 409);
  if (databaseError.code === "23503") throw new InventoryServiceError("One or more referenced records do not exist or are in use.", 400);
  if (databaseError.code === "23514" || databaseError.code === "22P02") throw new InventoryServiceError("The submitted inventory data is invalid.", 400);
  if (databaseError.message?.includes("insufficient") || databaseError.message?.includes("on_hand_quantity")) throw new InventoryServiceError("The operation would make stock negative.", 409);
  throw error;
}

async function execute<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); } catch (error) { return translate(error); }
}

export const createLocation = (input: CreateLocationInput) => execute(() => repository.createLocation(input));
export const listLocations = (search: string, status: "all" | "active" | "inactive", page: number, limit: number) => execute(() => repository.listLocations(search, status, page, limit));
export const getLocation = (id: string) => execute(() => repository.findLocation(id));
export const updateLocation = (id: string, input: UpdateLocationInput) => execute(() => repository.updateLocation(id, input));
export const setLocationActive = (id: string, active: boolean) => execute(() => repository.setLocationActive(id, active));
export const archiveLocation = (id: string) => execute(() => repository.archiveLocation(id));
export const listBalances = (filters: Parameters<typeof repository.listBalances>[0]) => execute(() => repository.listBalances(filters));
export const listMovements = (filters: Parameters<typeof repository.listMovements>[0]) => execute(() => repository.listMovements(filters));
export const listBatches = (filters: Parameters<typeof repository.listBatches>[0]) => execute(() => repository.listBatches(filters));
export const listSerials = (filters: Parameters<typeof repository.listSerials>[0]) => execute(() => repository.listSerials(filters));
export const listLowStock = (filters: Parameters<typeof repository.listLowStock>[0]) => execute(() => repository.listLowStock(filters));
export const listExpiryAlerts = (filters: Parameters<typeof repository.listExpiryAlerts>[0]) => execute(() => repository.listExpiryAlerts(filters));

export async function recordOpeningStock(input: OpeningStockInput, userId: string): Promise<{ movement_id: string; replayed: boolean }> {
  return execute(() => withTransaction(async (client) => {
    // Serialize concurrent retries before inspecting either idempotency table.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [input.idempotency_key]);
    const payload = JSON.stringify({
      product_variant_id: input.product_variant_id, location_id: input.location_id,
      unit_id: input.unit_id, quantity: input.quantity, batch_id: input.batch_id ?? null,
      batch: input.batch ?? null, serial_numbers: input.serial_numbers ?? null,
      ...(input.unit_cost === undefined ? {} : { unit_cost: input.unit_cost }), notes: input.notes ?? null,
    });
    const prior = await client.query<{movement_id: string; same_payload: boolean; same_user: boolean}>(
      `SELECT movement_id, request_payload = $2::jsonb AS same_payload, created_by = $3 AS same_user
       FROM inventory_opening_stock_commands WHERE idempotency_key = $1`, [input.idempotency_key, payload, userId],
    );
    if (prior.rows[0]) {
      if (!prior.rows[0].same_payload || !prior.rows[0].same_user)
        throw new InventoryServiceError("This idempotency key was already used for a different request.", 409);
      return { movement_id: prior.rows[0].movement_id, replayed: true };
    }
    if (await repository.findMovementByIdempotencyKey(client, input.idempotency_key))
      throw new InventoryServiceError("This idempotency key is already in use and cannot safely be replayed.", 409);

    const location = await client.query("SELECT id FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE", [input.location_id]);
    if (!location.rowCount) throw new InventoryServiceError("The selected inventory location is invalid or inactive.", 400);
    const variant = await client.query<{tracking_policy:string; conversion_factor:string; allows_fraction:boolean; base_allows_fraction:boolean}>(
      `SELECT v.tracking_policy, vu.conversion_factor, u.allows_fraction, bu.allows_fraction AS base_allows_fraction
       FROM product_variants v JOIN products p ON p.id = v.product_id
       JOIN product_variant_units vu ON vu.product_variant_id = v.id AND vu.unit_id = $2
       JOIN units u ON u.id = vu.unit_id
       JOIN units bu ON bu.id = v.base_unit_id
       WHERE v.id = $1 AND v.is_active AND v.deleted_at IS NULL AND v.base_unit_id IS NOT NULL
         AND p.is_active AND p.deleted_at IS NULL AND u.is_active AND u.deleted_at IS NULL
         AND bu.is_active AND bu.deleted_at IS NULL
       FOR SHARE OF v,p,vu,u,bu`, [input.product_variant_id, input.unit_id],
    );
    const selected = variant.rows[0];
    if (!selected) throw new InventoryServiceError("The product, its base unit, or the selected unit is invalid or inactive.", 400);
    const qty = await client.query<{valid_precision:boolean; whole_units:boolean; whole_base_units:boolean; serial_count_matches:boolean}>(
      `SELECT $1::numeric * $2::numeric = trunc($1::numeric * $2::numeric, 8)
          AND $1::numeric * $2::numeric < 1000000000000::numeric AS valid_precision,
        $1::numeric = trunc($1::numeric) AS whole_units,
        $1::numeric * $2::numeric = trunc($1::numeric * $2::numeric) AS whole_base_units,
        $1::numeric * $2::numeric = $3::integer AS serial_count_matches`,
      [input.quantity, selected.conversion_factor, input.serial_numbers?.length ?? 0],
    );
    const checked = qty.rows[0]!;
    if (!checked.valid_precision || (!selected.allows_fraction && !checked.whole_units) || (!selected.base_allows_fraction && !checked.whole_base_units))
      throw new InventoryServiceError("The quantity or conversion is incompatible with the unit precision.", 400);

    let batchId: string | null = input.batch_id ?? null;
    if (selected.tracking_policy === "BATCH" || selected.tracking_policy === "BATCH_EXPIRY") {
      if (!input.batch_id && !input.batch) throw new InventoryServiceError("A batch is required for this product.", 400);
      if (input.serial_numbers) throw new InventoryServiceError("Serial numbers are not allowed for a batch-tracked product.", 400);
      if (input.batch) {
        if (selected.tracking_policy === "BATCH_EXPIRY" && !input.batch.expiry_date)
          throw new InventoryServiceError("Expiry date is required for this product.", 400);
        if (selected.tracking_policy === "BATCH" && input.batch.expiry_date)
          throw new InventoryServiceError("Expiry is not enabled for this product.", 400);
        const batch = await client.query<{id:string}>(`INSERT INTO inventory_batches (product_variant_id,batch_number,manufacture_date,expiry_date)
          VALUES ($1,$2,$3,$4) RETURNING id`, [input.product_variant_id, input.batch.batch_number, input.batch.manufacture_date ?? null, input.batch.expiry_date ?? null]);
        batchId = batch.rows[0]!.id;
      } else {
        const batch = await client.query("SELECT id FROM inventory_batches WHERE id=$1 AND product_variant_id=$2 FOR SHARE", [batchId, input.product_variant_id]);
        if (!batch.rowCount) throw new InventoryServiceError("The selected batch does not belong to this product.", 400);
      }
    } else if (input.batch || input.batch_id) {
      throw new InventoryServiceError("This product cannot use a batch.", 400);
    }
    const serialIds: string[] = [];
    if (selected.tracking_policy === "SERIAL") {
      if (!input.serial_numbers || !checked.serial_count_matches)
        throw new InventoryServiceError("Provide one distinct serial number for each base unit.", 400);
      for (const serial of input.serial_numbers) {
        const created = await client.query<{id:string}>(`INSERT INTO inventory_serials (product_variant_id,serial_number,current_location_id,serial_status)
          VALUES ($1,$2,$3,'AVAILABLE') RETURNING id`, [input.product_variant_id, serial, input.location_id]);
        serialIds.push(created.rows[0]!.id);
      }
    } else if (input.serial_numbers) {
      throw new InventoryServiceError("Serial numbers are only allowed for serial-tracked products.", 400);
    }

    const result = await client.query<{id:string}>(`INSERT INTO stock_movements
      (product_variant_id,location_id,batch_id,movement_type,quantity_delta,entered_quantity,unit_id,unit_conversion_factor,idempotency_key,notes,created_by)
      VALUES ($1,$2,$3,'OPENING_STOCK',$4::numeric * $5::numeric,$4,$6,$5,$7,$8,$9) RETURNING id`,
      [input.product_variant_id,input.location_id,batchId,input.quantity,selected.conversion_factor,input.unit_id,input.idempotency_key,input.notes ?? null,userId]);
    const movementId = result.rows[0]!.id;
    if (input.unit_cost !== undefined) {
      await client.query(`INSERT INTO inventory_movement_costs (stock_movement_id,purchase_item_id,cost_delta)
        VALUES ($1,NULL,$2::numeric * $3::numeric)`, [movementId,input.quantity,input.unit_cost]);
      if (serialIds.length) {
        await client.query(`WITH ranked AS (
          SELECT id,ROW_NUMBER() OVER (ORDER BY id) AS rn,COUNT(*) OVER () AS n
          FROM inventory_serials WHERE id=ANY($1::uuid[])
        ), shares AS (
          SELECT *,TRUNC(($2::numeric * $3::numeric) / n,12) AS share FROM ranked
        )
        INSERT INTO inventory_serial_costs (inventory_serial_id,purchase_item_id,acquisition_cost)
        SELECT id,NULL,CASE WHEN rn=n THEN ($2::numeric * $3::numeric)-share*(n-1) ELSE share END FROM shares`,
        [serialIds,input.quantity,input.unit_cost]);
      }
    }
    await client.query(`INSERT INTO inventory_opening_stock_commands (idempotency_key,request_payload,movement_id,created_by) VALUES ($1,$2::jsonb,$3,$4)`, [input.idempotency_key,payload,movementId,userId]);
    await createAuditLog(client, {
      tableName: "stock_movements", recordId: movementId, action: "CREATE",
      newValues: { movement_type: "OPENING_STOCK", product_variant_id: input.product_variant_id, location_id: input.location_id, batch_id: batchId, serial_numbers: input.serial_numbers ?? null, quantity: input.quantity, unit_id: input.unit_id, unit_cost: input.unit_cost ?? null },
      performedBy: userId, permissionUsed: "inventory.opening-stock.create",
    });
    return { movement_id: movementId, replayed: false };
  }));
}