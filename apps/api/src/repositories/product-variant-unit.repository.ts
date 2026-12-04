import type { PoolClient } from "pg";
import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";

import type {
  ProductVariantUnitRow,
  ProductVariantUnitContext,
} from "../types/product-variant-unit.types.js";

import type {
  CreateProductVariantUnitInput,
  UpdateProductVariantUnitInput,
} from "../validators/product-variant-unit.validator.js";

const unitSelect = `
  SELECT
    pvu.id,
    pvu.product_variant_id,
    pvu.unit_id,
    u.code AS unit_code,
    u.name AS unit_name,
    u.symbol AS unit_symbol,
    pvu.conversion_factor::text AS conversion_factor,
    pvu.is_purchase_unit,
    pvu.is_sale_unit,
    (pv.base_unit_id = pvu.unit_id) AS is_base_unit,
    pvu.created_at,
    pvu.updated_at
  FROM product_variant_units pvu
  JOIN units u ON u.id = pvu.unit_id
  JOIN product_variants pv ON pv.id = pvu.product_variant_id
`;

export async function findVariant(
  variantId: string
): Promise<ProductVariantUnitContext | null> {
  const result = await pool.query<ProductVariantUnitContext>(
    `SELECT
       pv.id,
       pv.base_unit_id
     FROM product_variants pv
     JOIN products p ON p.id = pv.product_id
     WHERE pv.id = $1
       AND pv.deleted_at IS NULL
       AND pv.is_active = TRUE
       AND p.deleted_at IS NULL
       AND p.is_active = TRUE`,
    [variantId]
  );

  return result.rows[0] ?? null;
}

export async function listByVariant(
  variantId: string
): Promise<ProductVariantUnitRow[]> {
  const result = await pool.query<ProductVariantUnitRow>(
    `${unitSelect}
     WHERE pvu.product_variant_id = $1
     ORDER BY
       (pv.base_unit_id = pvu.unit_id) DESC,
       pvu.conversion_factor ASC,
       u.name ASC`,
    [variantId]
  );

  return result.rows;
}

export async function createForVariant(
  variantId: string,
  input: CreateProductVariantUnitInput
): Promise<ProductVariantUnitRow> {
  return withTransaction(async (client: PoolClient) => {
    const variantResult = await client.query<{
      id: string;
      base_unit_id: string | null;
    }>(
      `SELECT pv.id, pv.base_unit_id
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = $1
         AND pv.deleted_at IS NULL
         AND pv.is_active = TRUE
         AND p.deleted_at IS NULL
         AND p.is_active = TRUE
       FOR UPDATE OF pv`,
      [variantId]
    );

    const variant = variantResult.rows[0];

    if (!variant) {
      throw new Error("VARIANT_NOT_FOUND");
    }

    const unitResult = await client.query<{ id: string }>(
      `SELECT id
       FROM units
       WHERE id = $1
         AND deleted_at IS NULL
         AND is_active = TRUE`,
      [input.unit_id]
    );

    if (!unitResult.rows[0]) {
      throw new Error("UNIT_NOT_FOUND");
    }

    if (input.is_base_unit) {
      if (
        variant.base_unit_id &&
        variant.base_unit_id !== input.unit_id
      ) {
        throw new Error("BASE_UNIT_ALREADY_SET");
      }

      if (input.conversion_factor !== 1) {
        throw new Error("BASE_UNIT_FACTOR_MUST_BE_ONE");
      }
    }

    const insertResult = await client.query<{ id: string }>(
      `INSERT INTO product_variant_units (
         product_variant_id,
         unit_id,
         conversion_factor,
         is_purchase_unit,
         is_sale_unit
       )
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [
        variantId,
        input.unit_id,
        input.conversion_factor,
        input.is_purchase_unit,
        input.is_sale_unit,
      ]
    );

    if (input.is_base_unit && !variant.base_unit_id) {
      await client.query(
        `UPDATE product_variants
         SET base_unit_id = $2,
             updated_at = NOW()
         WHERE id = $1`,
        [variantId, input.unit_id]
      );
    }

    return findUnitConfiguration(
      client,
      variantId,
      input.unit_id
    );
  });
}

async function findUnitConfiguration(
  client: PoolClient,
  variantId: string,
  unitId: string
): Promise<ProductVariantUnitRow> {
  const result = await client.query<ProductVariantUnitRow>(
    `${unitSelect}
     WHERE pvu.product_variant_id = $1
       AND pvu.unit_id = $2`,
    [variantId, unitId]
  );

  const row = result.rows[0];

  if (!row) {
    throw new Error("VARIANT_UNIT_NOT_FOUND");
  }

  return row;
}

export async function updateForVariant(
  variantId: string,
  unitId: string,
  input: UpdateProductVariantUnitInput
): Promise<ProductVariantUnitRow | null> {
  return withTransaction(async (client) => {
    const variantResult = await client.query<{
      id: string;
      base_unit_id: string | null;
    }>(
      `SELECT pv.id, pv.base_unit_id
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = $1
         AND pv.deleted_at IS NULL
         AND pv.is_active = TRUE
         AND p.deleted_at IS NULL
         AND p.is_active = TRUE
       FOR UPDATE OF pv`,
      [variantId]
    );

    const variant = variantResult.rows[0];

    if (!variant) {
      throw new Error("VARIANT_NOT_FOUND");
    }

    const existingResult = await client.query<{
      unit_id: string;
      is_purchase_unit: boolean;
      is_sale_unit: boolean;
    }>(
      `SELECT unit_id, is_purchase_unit, is_sale_unit
       FROM product_variant_units
       WHERE product_variant_id = $1
         AND unit_id = $2
       FOR UPDATE`,
      [variantId, unitId]
    );

    const existing = existingResult.rows[0];

    if (!existing) {
      return null;
    }

    const isBaseUnit = variant.base_unit_id === unitId;

    if (
      isBaseUnit &&
      input.conversion_factor !== undefined &&
      input.conversion_factor !== 1
    ) {
      throw new Error("BASE_UNIT_FACTOR_MUST_BE_ONE");
    }

    const purchase =
      input.is_purchase_unit ?? existing.is_purchase_unit;

    const sale = input.is_sale_unit ?? existing.is_sale_unit;

    if (!purchase && !sale) {
      throw new Error("UNIT_USAGE_REQUIRED");
    }

    await client.query(
      `UPDATE product_variant_units
       SET
         conversion_factor = COALESCE($3, conversion_factor),
         is_purchase_unit = $4,
         is_sale_unit = $5,
         updated_at = NOW()
       WHERE product_variant_id = $1
         AND unit_id = $2`,
      [
        variantId,
        unitId,
        input.conversion_factor ?? null,
        purchase,
        sale,
      ]
    );

    return findUnitConfiguration(client, variantId, unitId);
  });
}

export async function removeFromVariant(
  variantId: string,
  unitId: string
): Promise<boolean> {
  const result = await pool.query(
    `DELETE FROM product_variant_units
     WHERE product_variant_id = $1
       AND unit_id = $2`,
    [variantId, unitId]
  );

  return (result.rowCount ?? 0) > 0;
}

export async function setBaseUnit(
  variantId: string,
  unitId: string
): Promise<ProductVariantUnitRow | null> {
  return withTransaction(async (client) => {
    const variantResult = await client.query<{
      id: string;
      base_unit_id: string | null;
    }>(
      `SELECT pv.id, pv.base_unit_id
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id = $1
         AND pv.deleted_at IS NULL
         AND pv.is_active = TRUE
         AND p.deleted_at IS NULL
         AND p.is_active = TRUE
       FOR UPDATE OF pv`,
      [variantId]
    );

    const variant = variantResult.rows[0];

    if (!variant) {
      throw new Error("VARIANT_NOT_FOUND");
    }

    if (
      variant.base_unit_id &&
      variant.base_unit_id !== unitId
    ) {
      throw new Error("BASE_UNIT_ALREADY_SET");
    }

    const configuredUnit = await client.query<{
      conversion_factor: string;
    }>(
      `SELECT conversion_factor::text
       FROM product_variant_units
       WHERE product_variant_id = $1
         AND unit_id = $2
       FOR UPDATE`,
      [variantId, unitId]
    );

    const unit = configuredUnit.rows[0];

    if (!unit) {
      throw new Error("VARIANT_UNIT_NOT_FOUND");
    }

    if (Number(unit.conversion_factor) !== 1) {
      throw new Error("BASE_UNIT_FACTOR_MUST_BE_ONE");
    }

    await client.query(
      `UPDATE product_variants
       SET base_unit_id = $2,
           updated_at = NOW()
       WHERE id = $1`,
      [variantId, unitId]
    );

    return findUnitConfiguration(client, variantId, unitId);
  });
}