import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";
import type {
  ProductCategoryListResult,
  ProductCategoryRow,
} from "../types/product-category.types.js";
import type {
  CreateProductCategoryInput,
  UpdateProductCategoryInput,
} from "../validators/product-category.validator.js";

const SELECT_FIELDS = `
  c.id,
  c.department_id,
  d.name AS department_name,
  c.parent_id,
  p.name AS parent_name,
  c.code,
  c.name,
  c.product_type,
  c.description,
  c.is_active,
  c.created_at,
  c.updated_at,
  c.deleted_at
`;

export async function createProductCategory(
  input: CreateProductCategoryInput
): Promise<ProductCategoryRow> {
  const id = await withTransaction(async client => {
  const result = await client.query<ProductCategoryRow>(
    `INSERT INTO product_categories
       (department_id, parent_id, code, name, description, product_type)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING
       id, department_id, parent_id, code, name, description,
       is_active, created_at, updated_at, deleted_at`,
    [
      input.department_id,
      input.parent_id ?? null,
      input.code ?? null,
      input.name,
      input.description ?? null,
      input.product_type ?? "BOTH",
    ]
  );
  for (const attribute of input.attributes) {
    await client.query(`INSERT INTO product_attribute_definitions (category_id, name, data_type, unit_label, is_required) VALUES ($1,$2,$3,$4,$5)`, [result.rows[0]!.id, attribute.name, attribute.data_type, attribute.unit_label ?? null, attribute.is_required]);
  }
  return result.rows[0]!.id;
  });
  const category = await findProductCategoryById(id);
  return category!;
}

export async function findDepartmentForCategory(
  departmentId: string
): Promise<{ id: string; is_active: boolean } | null> {
  const result = await pool.query<{ id: string; is_active: boolean }>(
    `SELECT id, is_active
     FROM departments
     WHERE id = $1 AND deleted_at IS NULL`,
    [departmentId]
  );

  return result.rows[0] ?? null;
}

export async function findParentCategory(
  parentId: string
): Promise<{ id: string; department_id: string; is_active: boolean } | null> {
  const result = await pool.query<{
    id: string;
    department_id: string;
    is_active: boolean;
  }>(
    `SELECT id, department_id, is_active
     FROM product_categories
     WHERE id = $1 AND deleted_at IS NULL`,
    [parentId]
  );

  return result.rows[0] ?? null;
}

export async function isDescendantCategory(
  categoryId: string,
  possibleDescendantId: string
): Promise<boolean> {
  const result = await pool.query<{ exists: boolean }>(
    `WITH RECURSIVE descendants AS (
       SELECT id
       FROM product_categories
       WHERE parent_id = $1 AND deleted_at IS NULL

       UNION ALL

       SELECT child.id
       FROM product_categories child
       INNER JOIN descendants parent ON child.parent_id = parent.id
       WHERE child.deleted_at IS NULL
     )
     SELECT EXISTS (
       SELECT 1 FROM descendants WHERE id = $2
     ) AS exists`,
    [categoryId, possibleDescendantId]
  );

  return result.rows[0]?.exists ?? false;
}

export async function listProductCategories(
  search: string,
  departmentId: string | undefined,
  level: "all" | "root" | "child",
  status: "all" | "active" | "inactive",
  page: number,
  limit: number
): Promise<ProductCategoryListResult> {
  const conditions: string[] = ["c.deleted_at IS NULL"];
  const params: unknown[] = [];

  if (search) {
    params.push(search);
    conditions.push(
      `(c.name ILIKE '%' || $${params.length} || '%'
        OR COALESCE(c.code, '') ILIKE '%' || $${params.length} || '%')`
    );
  }

  if (departmentId) {
    params.push(departmentId);
    conditions.push(`c.department_id = $${params.length}`);
  }

  if (level === "root") {
    conditions.push("c.parent_id IS NULL");
  } else if (level === "child") {
    conditions.push("c.parent_id IS NOT NULL");
  }

  if (status !== "all") {
    params.push(status === "active");
    conditions.push(`c.is_active = $${params.length}`);
  }

  const whereClause = conditions.join(" AND ");

  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM product_categories c
     WHERE ${whereClause}`,
    params
  );

  const dataParams = [...params, limit, (page - 1) * limit];

  const result = await pool.query<ProductCategoryRow>(
    `SELECT ${SELECT_FIELDS}
     FROM product_categories c
     INNER JOIN departments d ON d.id = c.department_id
     LEFT JOIN product_categories p ON p.id = c.parent_id
     WHERE ${whereClause}
     ORDER BY d.name ASC, c.parent_id NULLS FIRST, c.name ASC
     LIMIT $${dataParams.length - 1}
     OFFSET $${dataParams.length}`,
    dataParams
  );

  return {
    data: result.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

export async function findProductCategoryById(
  id: string
): Promise<ProductCategoryRow | null> {
  const result = await pool.query<ProductCategoryRow>(
    `SELECT ${SELECT_FIELDS}
     FROM product_categories c
     INNER JOIN departments d ON d.id = c.department_id
     LEFT JOIN product_categories p ON p.id = c.parent_id
     WHERE c.id = $1 AND c.deleted_at IS NULL`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function updateProductCategory(
  id: string,
  input: UpdateProductCategoryInput
): Promise<ProductCategoryRow | null> {
  if (input.product_type && input.product_type !== "BOTH") {
    const conflict = await pool.query<{exists:boolean}>(`SELECT EXISTS (SELECT 1 FROM products p WHERE p.category_id=$1 AND p.deleted_at IS NULL AND (EXISTS (SELECT 1 FROM product_variants v JOIN medicines m ON m.product_variant_id=v.id WHERE v.product_id=p.id) <> ($2 = 'MEDICINE'))) AS exists`, [id,input.product_type]);
    if (conflict.rows[0]?.exists) throw new Error("CATEGORY_PRODUCT_TYPE_IN_USE");
  }
  const result = await pool.query(
    `UPDATE product_categories
     SET
       parent_id = CASE
         WHEN $2::boolean THEN $3::uuid
         ELSE parent_id
       END,
       code = CASE
         WHEN $4::boolean THEN $5
         ELSE code
       END,
       name = COALESCE($6, name),
       description = CASE
         WHEN $7::boolean THEN $8
         ELSE description
       END,
       product_type = COALESCE($9, product_type),
       updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id`,
    [
      id,
      Object.hasOwn(input, "parent_id"),
      input.parent_id ?? null,
      Object.hasOwn(input, "code"),
      input.code ?? null,
      input.name ?? null,
      Object.hasOwn(input, "description"),
      input.description ?? null,
      input.product_type ?? null,
    ]
  );

  if (!result.rows[0]) return null;
  return findProductCategoryById(id);
}

export async function setProductCategoryActive(
  id: string,
  isActive: boolean
): Promise<ProductCategoryRow | null> {
  const result = await pool.query<{ id: string }>(
    `UPDATE product_categories
     SET is_active = $2, updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
       AND is_active <> $2
     RETURNING id`,
    [id, isActive]
  );

  if (!result.rows[0]) return null;
  return findProductCategoryById(id);
}

export async function archiveProductCategory(
  id: string
): Promise<ProductCategoryRow | null> {
  const result = await pool.query<{ id: string }>(
    `UPDATE product_categories
     SET deleted_at = NOW(),
         is_active = FALSE,
         updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING id`,
    [id]
  );

  if (!result.rows[0]) return null;
  return findProductCategoryByIdIncludingArchived(id);
}

export async function listArchivedProductCategories(
  search: string,
  departmentId: string | undefined,
  page: number,
  limit: number
): Promise<ProductCategoryListResult> {
  const conditions: string[] = ["c.deleted_at IS NOT NULL"];
  const params: unknown[] = [];

  if (search) {
    params.push(search);
    conditions.push(
      `(c.name ILIKE '%' || $${params.length} || '%'
        OR COALESCE(c.code, '') ILIKE '%' || $${params.length} || '%')`
    );
  }

  if (departmentId) {
    params.push(departmentId);
    conditions.push(`c.department_id = $${params.length}`);
  }

  const whereClause = conditions.join(" AND ");

  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM product_categories c
     WHERE ${whereClause}`,
    params
  );

  const dataParams = [...params, limit, (page - 1) * limit];

  const result = await pool.query<ProductCategoryRow>(
    `SELECT ${SELECT_FIELDS}
     FROM product_categories c
     INNER JOIN departments d ON d.id = c.department_id
     LEFT JOIN product_categories p ON p.id = c.parent_id
     WHERE ${whereClause}
     ORDER BY c.deleted_at DESC
     LIMIT $${dataParams.length - 1}
     OFFSET $${dataParams.length}`,
    dataParams
  );

  return {
    data: result.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

export async function findProductCategoryByIdIncludingArchived(
  id: string
): Promise<ProductCategoryRow | null> {
  const result = await pool.query<ProductCategoryRow>(
    `SELECT ${SELECT_FIELDS}
     FROM product_categories c
     INNER JOIN departments d ON d.id = c.department_id
     LEFT JOIN product_categories p ON p.id = c.parent_id
     WHERE c.id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function restoreProductCategory(
  id: string
): Promise<ProductCategoryRow | null> {
  const result = await pool.query<{ id: string }>(
    `UPDATE product_categories
     SET deleted_at = NULL,
         is_active = TRUE,
         updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NOT NULL
     RETURNING id`,
    [id]
  );

  if (!result.rows[0]) return null;
  return findProductCategoryById(id);
}
