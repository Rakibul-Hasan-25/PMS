import type { PoolClient } from "pg";
import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";

import type {
  ProductBarcodeRow,
  ProductBarcodeLookupRow,
} from "../types/product-barcode.types.js";

import type {
  CreateProductBarcodeInput,
  UpdateProductBarcodeInput,
} from "../validators/product-barcode.validator.js";

export async function findActiveVariant(
  variantId: string
): Promise<boolean> {
  const result = await pool.query(
    `SELECT pv.id
     FROM product_variants pv
     JOIN products p ON p.id = pv.product_id
     WHERE pv.id = $1
       AND pv.deleted_at IS NULL
       AND pv.is_active = TRUE
       AND p.deleted_at IS NULL
       AND p.is_active = TRUE`,
    [variantId]
  );

  return result.rowCount === 1;
}

export async function listByVariant(
  variantId: string
): Promise<ProductBarcodeRow[]> {
  const result = await pool.query<ProductBarcodeRow>(
    `SELECT
       id,
       product_variant_id,
       barcode_value,
       barcode_type,
       is_primary,
       created_at,
       updated_at,
       deleted_at
     FROM product_barcodes
     WHERE product_variant_id = $1
       AND deleted_at IS NULL
     ORDER BY is_primary DESC, created_at ASC`,
    [variantId]
  );

  return result.rows;
}

async function findBarcodeWithClient(
  client: PoolClient,
  barcodeId: string
): Promise<ProductBarcodeRow | null> {
  const result = await client.query<ProductBarcodeRow>(
    `SELECT
       id,
       product_variant_id,
       barcode_value,
       barcode_type,
       is_primary,
       created_at,
       updated_at,
       deleted_at
     FROM product_barcodes
     WHERE id = $1
       AND deleted_at IS NULL`,
    [barcodeId]
  );

  return result.rows[0] ?? null;
}

export async function createForVariant(
  variantId: string,
  input: CreateProductBarcodeInput
): Promise<ProductBarcodeRow> {
  return withTransaction(async (client) => {
    const variant = await client.query(
      `SELECT pv.id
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

    if (!variant.rows[0]) {
      throw new Error("VARIANT_NOT_FOUND");
    }

    const primaryResult = await client.query(
      `SELECT id
       FROM product_barcodes
       WHERE product_variant_id = $1
         AND is_primary = TRUE
         AND deleted_at IS NULL`,
      [variantId]
    );

    const makePrimary =
      input.is_primary || primaryResult.rows.length === 0;

    if (makePrimary) {
      await client.query(
        `UPDATE product_barcodes
         SET is_primary = FALSE,
             updated_at = NOW()
         WHERE product_variant_id = $1
           AND deleted_at IS NULL
           AND is_primary = TRUE`,
        [variantId]
      );
    }

    const result = await client.query<{ id: string }>(
      `INSERT INTO product_barcodes (
         product_variant_id,
         barcode_value,
         barcode_type,
         is_primary
       )
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [
        variantId,
        input.barcode_value,
        input.barcode_type,
        makePrimary,
      ]
    );

    const barcode = await findBarcodeWithClient(
      client,
      result.rows[0]!.id
    );

    if (!barcode) {
      throw new Error("BARCODE_NOT_FOUND");
    }

    return barcode;
  });
}

export async function updateBarcode(
  barcodeId: string,
  input: UpdateProductBarcodeInput
): Promise<ProductBarcodeRow | null> {
  const result = await pool.query<ProductBarcodeRow>(
    `UPDATE product_barcodes
     SET
       barcode_value = COALESCE($2, barcode_value),
       barcode_type = COALESCE($3, barcode_type),
       updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
     RETURNING
       id,
       product_variant_id,
       barcode_value,
       barcode_type,
       is_primary,
       created_at,
       updated_at,
       deleted_at`,
    [
      barcodeId,
      input.barcode_value ?? null,
      input.barcode_type ?? null,
    ]
  );

  return result.rows[0] ?? null;
}

export async function setPrimaryBarcode(
  barcodeId: string
): Promise<ProductBarcodeRow | null> {
  return withTransaction(async (client) => {
    const targetResult = await client.query<{
      id: string;
      product_variant_id: string;
    }>(
      `SELECT pb.id, pb.product_variant_id
       FROM product_barcodes pb
       JOIN product_variants pv
         ON pv.id = pb.product_variant_id
       JOIN products p ON p.id = pv.product_id
       WHERE pb.id = $1
         AND pb.deleted_at IS NULL
         AND pv.deleted_at IS NULL
         AND pv.is_active = TRUE
         AND p.deleted_at IS NULL
         AND p.is_active = TRUE
       FOR UPDATE OF pv, pb`,
      [barcodeId]
    );

    const target = targetResult.rows[0];

    if (!target) {
      return null;
    }

    await client.query(
      `UPDATE product_barcodes
       SET is_primary = FALSE,
           updated_at = NOW()
       WHERE product_variant_id = $1
         AND deleted_at IS NULL
         AND is_primary = TRUE`,
      [target.product_variant_id]
    );

    await client.query(
      `UPDATE product_barcodes
       SET is_primary = TRUE,
           updated_at = NOW()
       WHERE id = $1`,
      [barcodeId]
    );

    return findBarcodeWithClient(client, barcodeId);
  });
}

export async function archiveBarcode(
  barcodeId: string
): Promise<ProductBarcodeRow | null> {
  const result = await pool.query<ProductBarcodeRow>(
    `UPDATE product_barcodes
     SET
       deleted_at = NOW(),
       is_primary = FALSE,
       updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
     RETURNING
       id,
       product_variant_id,
       barcode_value,
       barcode_type,
       is_primary,
       created_at,
       updated_at,
       deleted_at`,
    [barcodeId]
  );

  return result.rows[0] ?? null;
}

export async function lookupBarcode(
  barcodeValue: string
): Promise<ProductBarcodeLookupRow | null> {
  const result = await pool.query<ProductBarcodeLookupRow>(
    `SELECT
       pb.id,
       pb.product_variant_id,
       pb.barcode_value,
       pb.barcode_type,
       pb.is_primary,
       pb.created_at,
       pb.updated_at,
       pb.deleted_at,
       p.id AS product_id,
       p.name AS product_name,
       pv.variant_name,
       pv.sku_code,
       p.category_id,
       p.brand_id
     FROM product_barcodes pb
     JOIN product_variants pv
       ON pv.id = pb.product_variant_id
     JOIN products p
       ON p.id = pv.product_id
     WHERE UPPER(BTRIM(pb.barcode_value)) =
           UPPER(BTRIM($1))
       AND pb.deleted_at IS NULL
       AND pv.deleted_at IS NULL
       AND pv.is_active = TRUE
       AND p.deleted_at IS NULL
       AND p.is_active = TRUE
     LIMIT 1`,
    [barcodeValue]
  );

  return result.rows[0] ?? null;
}