import { pool } from "../config/database.js";

import type {
  ProductAttributeDefinitionListResult,
  ProductAttributeDefinitionRow,
} from "../types/product-attribute-definition.types.js";

import type {
  CreateProductAttributeDefinitionInput,
  UpdateProductAttributeDefinitionInput,
} from "../validators/product-attribute-definition.validator.js";

const SELECT_COLUMNS = `
  ad.id,
  ad.category_id,
  pc.name AS category_name,
  ad.name,
  ad.data_type,
  ad.unit_label,
  ad.is_required,
  ad.created_at,
  ad.updated_at,
  ad.deleted_at
`;

export async function findActiveCategory(
  categoryId: string
): Promise<boolean> {
  const result = await pool.query(
    `SELECT 1
     FROM product_categories
     WHERE id = $1
       AND deleted_at IS NULL
       AND is_active = TRUE`,
    [categoryId]
  );

  return (result.rowCount ?? 0) > 0;
}

export async function createProductAttributeDefinition(
  input: CreateProductAttributeDefinitionInput
): Promise<ProductAttributeDefinitionRow> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO product_attribute_definitions
      (category_id, name, data_type, unit_label, is_required)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      input.category_id ?? null,
      input.name,
      input.data_type,
      input.unit_label ?? null,
      input.is_required,
    ]
  );

  const created = await findProductAttributeDefinitionById(
    result.rows[0]!.id
  );

  if (!created) {
    throw new Error("CREATED_PRODUCT_ATTRIBUTE_NOT_FOUND");
  }

  return created;
}

export async function listProductAttributeDefinitions(
  search: string,
  scope: "all" | "global" | "category",
  categoryId: string | undefined,
  page: number,
  limit: number
): Promise<ProductAttributeDefinitionListResult> {
  const conditions = [
    "ad.deleted_at IS NULL",
    `(ad.name ILIKE '%' || $1 || '%'
      OR COALESCE(ad.unit_label, '') ILIKE '%' || $1 || '%')`,
  ];

  const params: unknown[] = [search];

  if (scope === "global") {
    conditions.push("ad.category_id IS NULL");
  }

  if (scope === "category") {
    params.push(categoryId);
    conditions.push(`ad.category_id = $${params.length}`);
  }

  const whereClause = conditions.join(" AND ");

  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM product_attribute_definitions ad
     WHERE ${whereClause}`,
    params
  );

  const rowsResult = await pool.query<ProductAttributeDefinitionRow>(
    `SELECT ${SELECT_COLUMNS}
     FROM product_attribute_definitions ad
     LEFT JOIN product_categories pc
       ON pc.id = ad.category_id
     WHERE ${whereClause}
     ORDER BY ad.name ASC
     LIMIT $${params.length + 1}
     OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit]
  );

  return {
    data: rowsResult.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

export async function findProductAttributeDefinitionById(
  id: string
): Promise<ProductAttributeDefinitionRow | null> {
  const result = await pool.query<ProductAttributeDefinitionRow>(
    `SELECT ${SELECT_COLUMNS}
     FROM product_attribute_definitions ad
     LEFT JOIN product_categories pc
       ON pc.id = ad.category_id
     WHERE ad.id = $1
       AND ad.deleted_at IS NULL`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function updateProductAttributeDefinition(
  id: string,
  input: UpdateProductAttributeDefinitionInput
): Promise<ProductAttributeDefinitionRow | null> {
  const result = await pool.query<{ id: string }>(
    `UPDATE product_attribute_definitions
     SET
       category_id = CASE
         WHEN $2::boolean THEN $3::uuid
         ELSE category_id
       END,
       name = COALESCE($4, name),
       data_type = COALESCE($5, data_type),
       unit_label = CASE
         WHEN $6::boolean THEN $7::text
         ELSE unit_label
       END,
       is_required = COALESCE($8, is_required),
       updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
     RETURNING id`,
    [
      id,
      Object.hasOwn(input, "category_id"),
      input.category_id ?? null,
      input.name ?? null,
      input.data_type ?? null,
      Object.hasOwn(input, "unit_label"),
      input.unit_label ?? null,
      input.is_required ?? null,
    ]
  );

  if (!result.rows[0]) return null;

  return findProductAttributeDefinitionById(id);
}

export async function archiveProductAttributeDefinition(
  id: string
): Promise<ProductAttributeDefinitionRow | null> {
  const result = await pool.query<{ id: string }>(
    `UPDATE product_attribute_definitions
     SET deleted_at = NOW(),
         updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
     RETURNING id`,
    [id]
  );

  if (!result.rows[0]) return null;

  return findArchivedProductAttributeDefinitionById(id);
}

async function findArchivedProductAttributeDefinitionById(
  id: string
): Promise<ProductAttributeDefinitionRow | null> {
  const result = await pool.query<ProductAttributeDefinitionRow>(
    `SELECT ${SELECT_COLUMNS}
     FROM product_attribute_definitions ad
     LEFT JOIN product_categories pc
       ON pc.id = ad.category_id
     WHERE ad.id = $1
       AND ad.deleted_at IS NOT NULL`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function listArchivedProductAttributeDefinitions(
  search: string,
  page: number,
  limit: number
): Promise<ProductAttributeDefinitionListResult> {
  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM product_attribute_definitions ad
     WHERE ad.deleted_at IS NOT NULL
       AND (
         ad.name ILIKE '%' || $1 || '%'
         OR COALESCE(ad.unit_label, '') ILIKE '%' || $1 || '%'
       )`,
    [search]
  );

  const rowsResult = await pool.query<ProductAttributeDefinitionRow>(
    `SELECT ${SELECT_COLUMNS}
     FROM product_attribute_definitions ad
     LEFT JOIN product_categories pc
       ON pc.id = ad.category_id
     WHERE ad.deleted_at IS NOT NULL
       AND (
         ad.name ILIKE '%' || $1 || '%'
         OR COALESCE(ad.unit_label, '') ILIKE '%' || $1 || '%'
       )
     ORDER BY ad.deleted_at DESC
     LIMIT $2 OFFSET $3`,
    [search, limit, (page - 1) * limit]
  );

  return {
    data: rowsResult.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

export async function restoreProductAttributeDefinition(
  id: string
): Promise<ProductAttributeDefinitionRow | null> {
  const result = await pool.query<{ id: string }>(
    `UPDATE product_attribute_definitions
     SET deleted_at = NULL,
         updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NOT NULL
     RETURNING id`,
    [id]
  );

  if (!result.rows[0]) return null;

  return findProductAttributeDefinitionById(id);
}