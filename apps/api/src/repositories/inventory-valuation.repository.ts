import type { PoolClient } from "pg";

// ======================================================
// TYPES
// ======================================================

export interface AcquisitionCost {
  purchase_item_id: string;
  purchase_id: string;
  product_variant_id: string;
  base_quantity: string;
  acquisition_cost: string | null;
  acquisition_cost_per_base_unit: string | null;
}

export interface WeightedAverageResult {
  quantity: string;
  value: string;
  unit_cost: string;
}

export type InventoryValuationStatus =
  | "VALUED"
  | "EMPTY"
  | "UNKNOWN_COST"
  | "QUANTITY_MISMATCH"
  | "INVALID_COST";

export type InventoryTrackingPolicy =
  | "QUANTITY"
  | "BATCH"
  | "BATCH_EXPIRY"
  | "SERIAL";

export interface InventoryCostBalance {
  inventory_balance_id: string;

  product_variant_id: string;

  location_id: string;

  batch_id: string | null;

  tracking_policy: InventoryTrackingPolicy;

  on_hand_quantity: string;

  reserved_quantity: string;

  available_quantity: string;

  movement_count: string;

  costed_movement_count: string;

  uncosted_movement_count: string;

  ledger_quantity: string;

  valuation_status: InventoryValuationStatus;

  inventory_value: string | null;

  average_unit_cost: string | null;

  valuation_available: boolean;
}

export interface InventorySerialValuation {
  inventory_serial_id: string;

  product_variant_id: string;

  serial_number: string;

  current_location_id: string | null;

  serial_status: string;

  purchase_item_id: string | null;

  acquisition_cost: string | null;

  valuation_available: boolean;
}

export interface InventoryCostBalanceKey {
  productVariantId: string;

  locationId: string;

  batchId: string | null;
}

export interface MovementCostInput {
  stockMovementId: string;

  purchaseItemId?: string | null;

  costDelta: string;
}

export interface OutgoingCostResult {
  quantity: string;

  cost: string;

  cost_delta: string;

  remaining_quantity: string;

  remaining_value: string;
}

// ======================================================
// PURCHASE ACQUISITION COSTS
// ======================================================

export async function getPurchaseAcquisitionCosts(
  client: PoolClient,
  purchaseId: string,
): Promise<AcquisitionCost[]> {
  const result = await client.query<AcquisitionCost>(
    `
    SELECT *
    FROM purchase_item_acquisition_costs
    WHERE purchase_id = $1
    ORDER BY purchase_item_id
    `,
    [purchaseId],
  );

  return result.rows;
}

// ======================================================
// CALCULATE WEIGHTED AVERAGE
// ======================================================

export async function calculateWeightedAverage(
  client: PoolClient,
  existingQuantity: string,
  existingValue: string,
  incomingQuantity: string,
  incomingValue: string,
): Promise<WeightedAverageResult> {
  const result =
    await client.query<WeightedAverageResult>(
      `
      SELECT

        ($1::numeric + $3::numeric)::text
          AS quantity,

        ($2::numeric + $4::numeric)::text
          AS value,

        ROUND(
          ($2::numeric + $4::numeric)
          /
          NULLIF($1::numeric + $3::numeric, 0),
          12
        )::text AS unit_cost

      WHERE
        $1::numeric >= 0

        AND $2::numeric >= 0

        AND (
          $1::numeric > 0
          OR $2::numeric = 0
        )

        AND $3::numeric > 0

        AND $4::numeric >= 0
      `,
      [
        existingQuantity,
        existingValue,
        incomingQuantity,
        incomingValue,
      ],
    );

  const row = result.rows[0];

  if (!row) {
    throw new Error(
      "INVALID_INVENTORY_COST_INPUT",
    );
  }

  return row;
}

// ======================================================
// GET INVENTORY COST BALANCE
// ======================================================

export async function getInventoryCostBalance(
  client: PoolClient,
  key: InventoryCostBalanceKey,
): Promise<InventoryCostBalance | null> {
  const result =
    await client.query<InventoryCostBalance>(
      `
      SELECT *
      FROM inventory_cost_balances

      WHERE product_variant_id = $1

        AND location_id = $2

        AND batch_id
            IS NOT DISTINCT FROM $3::uuid
      `,
      [
        key.productVariantId,
        key.locationId,
        key.batchId,
      ],
    );

  return result.rows[0] ?? null;
}

// ======================================================
// LOCK INVENTORY BALANCE
// ======================================================

export async function lockInventoryCostBalance(
  client: PoolClient,
  key: InventoryCostBalanceKey,
): Promise<InventoryCostBalance> {
  const locked = await client.query<{ id: string }>(
    `
    SELECT id

    FROM inventory_balances

    WHERE product_variant_id = $1

      AND location_id = $2

      AND batch_id
          IS NOT DISTINCT FROM $3::uuid

    FOR UPDATE
    `,
    [
      key.productVariantId,
      key.locationId,
      key.batchId,
    ],
  );

  if (!locked.rows[0]) {
    throw new Error(
      "INVENTORY_BALANCE_NOT_FOUND",
    );
  }

  const balance = await getInventoryCostBalance(
    client,
    key,
  );

  if (!balance) {
    throw new Error(
      "INVENTORY_BALANCE_NOT_FOUND",
    );
  }

  return balance;
}

// ======================================================
// REQUIRE KNOWN INVENTORY VALUE
// ======================================================

export async function requireValuedInventoryBalance(
  client: PoolClient,
  key: InventoryCostBalanceKey,
): Promise<InventoryCostBalance> {
  const balance = await lockInventoryCostBalance(
    client,
    key,
  );

  if (
    !balance.valuation_available ||
    balance.inventory_value === null
  ) {
    throw new Error(
      "INVENTORY_COST_UNKNOWN",
    );
  }

  return balance;
}

// ======================================================
// CALCULATE OUTGOING WEIGHTED-AVERAGE COST
// ======================================================

export async function calculateOutgoingCost(
  client: PoolClient,
  existingQuantity: string,
  existingValue: string,
  outgoingQuantity: string,
): Promise<OutgoingCostResult> {
  const result =
    await client.query<OutgoingCostResult>(
      `
      WITH inputs AS (

        SELECT

          $1::numeric AS existing_quantity,

          $2::numeric AS existing_value,

          $3::numeric AS outgoing_quantity

      ),

      calculated AS (

        SELECT

          existing_quantity,

          existing_value,

          outgoing_quantity,

          CASE

            WHEN outgoing_quantity
                 = existing_quantity

            THEN existing_value

            ELSE ROUND(
              existing_value
              * outgoing_quantity
              / NULLIF(existing_quantity, 0),
              12
            )

          END AS outgoing_cost

        FROM inputs

        WHERE existing_quantity > 0

          AND existing_value >= 0

          AND outgoing_quantity > 0

          AND outgoing_quantity
              <= existing_quantity

      )

      SELECT

        outgoing_quantity::text
          AS quantity,

        outgoing_cost::text
          AS cost,

        (-outgoing_cost)::text
          AS cost_delta,

        (
          existing_quantity - outgoing_quantity
        )::text AS remaining_quantity,

        (
          existing_value - outgoing_cost
        )::text AS remaining_value

      FROM calculated
      `,
      [
        existingQuantity,
        existingValue,
        outgoingQuantity,
      ],
    );

  const row = result.rows[0];

  if (!row) {
    throw new Error(
      "INVALID_OUTGOING_COST_INPUT",
    );
  }

  return row;
}

// ======================================================
// GET OUTGOING INVENTORY COST
// ======================================================

export async function getOutgoingInventoryCost(
  client: PoolClient,
  key: InventoryCostBalanceKey,
  outgoingQuantity: string,
): Promise<OutgoingCostResult> {
  const balance =
    await requireValuedInventoryBalance(
      client,
      key,
    );

  if (balance.tracking_policy === "SERIAL") {
    throw new Error(
      "SERIAL_SPECIFIC_COST_REQUIRED",
    );
  }

  if (balance.inventory_value === null) {
    throw new Error(
      "INVENTORY_COST_UNKNOWN",
    );
  }

  const available = await client.query<{
    sufficient: boolean;
  }>(
    `
    SELECT

      $1::numeric > 0

      AND $1::numeric <= $2::numeric

      AS sufficient
    `,
    [
      outgoingQuantity,
      balance.available_quantity,
    ],
  );

  if (!available.rows[0]?.sufficient) {
    throw new Error(
      "INSUFFICIENT_AVAILABLE_STOCK",
    );
  }

  return calculateOutgoingCost(
    client,
    balance.on_hand_quantity,
    balance.inventory_value,
    outgoingQuantity,
  );
}

// Physical stock operations must still be allowed when a historical balance
// has unknown cost. In that case we omit the cost row and the valuation view
// will continue to report UNKNOWN_COST instead of inventing a value.
export async function getOutgoingInventoryCostIfAvailable(
  client: PoolClient,
  key: InventoryCostBalanceKey,
  outgoingQuantity: string,
): Promise<OutgoingCostResult | null> {
  const balance = await getInventoryCostBalance(client, key);
  if (!balance || balance.valuation_status !== "VALUED" || !balance.valuation_available) {
    return null;
  }
  return getOutgoingInventoryCost(client, key, outgoingQuantity);
}

// ======================================================
// RECORD STOCK MOVEMENT COST
// ======================================================

export async function recordInventoryMovementCost(
  client: PoolClient,
  input: MovementCostInput,
): Promise<void> {
  await client.query(
    `
    INSERT INTO inventory_movement_costs (

      stock_movement_id,

      purchase_item_id,

      cost_delta

    )

    VALUES ($1, $2, $3)
    `,
    [
      input.stockMovementId,
      input.purchaseItemId ?? null,
      input.costDelta,
    ],
  );
}

// ======================================================
// GET INDIVIDUAL SERIAL COST
// ======================================================

export async function getInventorySerialCost(
  client: PoolClient,
  serialId: string,
): Promise<InventorySerialValuation | null> {
  const result =
    await client.query<InventorySerialValuation>(
      `
      SELECT *

      FROM inventory_serial_valuation

      WHERE inventory_serial_id = $1
      `,
      [serialId],
    );

  return result.rows[0] ?? null;
}

// ======================================================
// REQUIRE KNOWN SERIAL COST
// ======================================================

export async function requireInventorySerialCost(
  client: PoolClient,
  serialId: string,
): Promise<InventorySerialValuation> {
  const locked = await client.query<{ id: string }>(
    `
    SELECT id

    FROM inventory_serials

    WHERE id = $1

    FOR UPDATE
    `,
    [serialId],
  );

  if (!locked.rows[0]) {
    throw new Error(
      "INVENTORY_SERIAL_NOT_FOUND",
    );
  }

  const serial = await getInventorySerialCost(
    client,
    serialId,
  );

  if (!serial) {
    throw new Error(
      "INVENTORY_SERIAL_NOT_FOUND",
    );
  }

  if (
    !serial.valuation_available ||
    serial.acquisition_cost === null
  ) {
    throw new Error(
      "INVENTORY_SERIAL_COST_UNKNOWN",
    );
  }

  return serial;
}

// ======================================================
// RECORD INDIVIDUAL SERIAL COST
// ======================================================

export async function recordInventorySerialCost(
  client: PoolClient,
  serialId: string,
  acquisitionCost: string,
  purchaseItemId: string | null = null,
): Promise<void> {
  await client.query(
    `
    INSERT INTO inventory_serial_costs (

      inventory_serial_id,

      purchase_item_id,

      acquisition_cost

    )

    VALUES ($1, $2, $3)
    `,
    [
      serialId,
      purchaseItemId,
      acquisitionCost,
    ],
  );
}