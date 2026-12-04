import { pool } from "../config/database.js";

import type {
  AttributeDefinitionContext,
  ProductVariantAttributeValueRow,
  ProductVariantContext,
} from "../types/product-variant-attribute-value.types.js";

export async function findProductVariantContext(
  variantId: string
): Promise<ProductVariantContext | null> {
  const result = await pool.query<ProductVariantContext>(
    `SELECT
       pv.id,
       p.category_id
     FROM product_variants pv
     INNER JOIN products p
       ON p.id = pv.product_id
     WHERE pv.id = $1
       AND pv.deleted_at IS NULL
       AND pv.is_active = TRUE
       AND p.deleted_at IS NULL
       AND p.is_active = TRUE`,
    [variantId]
  );

  return result.rows[0] ?? null;
}

export async function findAttributeDefinitionContext(
  attributeDefinitionId: string
): Promise<AttributeDefinitionContext | null> {
  const result = await pool.query<AttributeDefinitionContext>(
    `SELECT
       id,
       category_id,
       name,
       data_type,
       is_required
     FROM product_attribute_definitions
     WHERE id = $1
       AND deleted_at IS NULL`,
    [attributeDefinitionId]
  );

  return result.rows[0] ?? null;
}

export async function listValuesByVariant(
  variantId: string
): Promise<ProductVariantAttributeValueRow[]> {
  const result = await pool.query<ProductVariantAttributeValueRow>(
    `SELECT
       v.id,
       v.product_variant_id,
       v.attribute_definition_id,
       d.name AS attribute_name,
       d.data_type,
       d.unit_label,
       d.is_required,
       v.value_text,
       v.created_at,
       v.updated_at
     FROM product_variant_attribute_values v
     INNER JOIN product_attribute_definitions d
       ON d.id = v.attribute_definition_id
     WHERE v.product_variant_id = $1
       AND d.deleted_at IS NULL
     ORDER BY d.name ASC`,
    [variantId]
  );

  return result.rows;
}

export async function upsertValue(
  variantId: string,
  attributeDefinitionId: string,
  valueText: string
): Promise<ProductVariantAttributeValueRow> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO product_variant_attribute_values (
       product_variant_id,
       attribute_definition_id,
       value_text
     )
     VALUES ($1, $2, $3)
     ON CONFLICT (product_variant_id, attribute_definition_id)
     DO UPDATE SET
       value_text = EXCLUDED.value_text,
       updated_at = NOW()
     RETURNING id`,
    [variantId, attributeDefinitionId, valueText]
  );

  const saved = await findValueById(result.rows[0]!.id);

  if (!saved) {
    throw new Error("SAVED_ATTRIBUTE_VALUE_NOT_FOUND");
  }

  return saved;
}

export async function findValueById(
  id: string
): Promise<ProductVariantAttributeValueRow | null> {
  const result = await pool.query<ProductVariantAttributeValueRow>(
    `SELECT
       v.id,
       v.product_variant_id,
       v.attribute_definition_id,
       d.name AS attribute_name,
       d.data_type,
       d.unit_label,
       d.is_required,
       v.value_text,
       v.created_at,
       v.updated_at
     FROM product_variant_attribute_values v
     INNER JOIN product_attribute_definitions d
       ON d.id = v.attribute_definition_id
     WHERE v.id = $1
       AND d.deleted_at IS NULL`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function deleteValue(
  variantId: string,
  attributeDefinitionId: string
): Promise<boolean> {
  const result = await pool.query(
    `DELETE FROM product_variant_attribute_values
     WHERE product_variant_id = $1
       AND attribute_definition_id = $2
     RETURNING id`,
    [variantId, attributeDefinitionId]
  );

  return (result.rowCount ?? 0) > 0;
}