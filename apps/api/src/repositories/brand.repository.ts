import { pool } from "../config/database.js";
import type {
  BrandListResult,
  BrandRow,
} from "../types/brand.types.js";
import type {
  CreateBrandInput,
  UpdateBrandInput,
} from "../validators/brand.validator.js";

const BRAND_COLUMNS = `
  id,
  name,
  description,
  product_type,
  is_active,
  created_at,
  updated_at,
  deleted_at
`;

export async function createBrand(
  input: CreateBrandInput
): Promise<BrandRow> {
  const result = await pool.query<BrandRow>(
    `INSERT INTO brands (name, description, product_type)
     VALUES ($1, $2, $3)
     RETURNING ${BRAND_COLUMNS}`,
    [input.name, input.description ?? null, input.product_type]
  );

  return result.rows[0]!;
}

export async function listBrands(
  search: string,
  status: "all" | "active" | "inactive",
  page: number,
  limit: number,
  productType?: "GENERAL" | "MEDICINE"
): Promise<BrandListResult> {
  const conditions: string[] = ["deleted_at IS NULL"];
  const params: unknown[] = [];

  if (search) {
    params.push(search);
    conditions.push(`name ILIKE '%' || $${params.length} || '%'`);
  }

  if (status !== "all") {
    params.push(status === "active");
    conditions.push(`is_active = $${params.length}`);
  }

  if (productType) {
    params.push(productType);
    conditions.push(`product_type IN ('BOTH', $${params.length})`);
  }

  const whereClause = conditions.join(" AND ");

  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM brands
     WHERE ${whereClause}`,
    params
  );

  const dataParams = [...params, limit, (page - 1) * limit];

  const result = await pool.query<BrandRow>(
    `SELECT ${BRAND_COLUMNS}
     FROM brands
     WHERE ${whereClause}
     ORDER BY name ASC
     LIMIT $${dataParams.length - 1}
     OFFSET $${dataParams.length}`,
    dataParams
  );

  return {
    data: result.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

export async function findBrandById(
  id: string
): Promise<BrandRow | null> {
  const result = await pool.query<BrandRow>(
    `SELECT ${BRAND_COLUMNS}
     FROM brands
     WHERE id = $1 AND deleted_at IS NULL`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function updateBrand(
  id: string,
  input: UpdateBrandInput
): Promise<BrandRow | null> {
  const result = await pool.query<BrandRow>(
    `UPDATE brands
     SET
       name = COALESCE($2, name),
       description = CASE
         WHEN $3::boolean THEN $4
         ELSE description
       END,
       updated_at = NOW()
       ,product_type = COALESCE($5, product_type)
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING ${BRAND_COLUMNS}`,
    [
      id,
      input.name ?? null,
      Object.hasOwn(input, "description"),
      input.description ?? null,
      input.product_type ?? null,
    ]
  );

  return result.rows[0] ?? null;
}

export async function setBrandActive(
  id: string,
  isActive: boolean
): Promise<BrandRow | null> {
  const result = await pool.query<BrandRow>(
    `UPDATE brands
     SET is_active = $2,
         updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
       AND is_active <> $2
     RETURNING ${BRAND_COLUMNS}`,
    [id, isActive]
  );

  return result.rows[0] ?? null;
}

export async function archiveBrand(
  id: string
): Promise<BrandRow | null> {
  const result = await pool.query<BrandRow>(
    `UPDATE brands
     SET deleted_at = NOW(),
         is_active = FALSE,
         updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NULL
     RETURNING ${BRAND_COLUMNS}`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function listArchivedBrands(
  search: string,
  page: number,
  limit: number
): Promise<BrandListResult> {
  const conditions: string[] = ["deleted_at IS NOT NULL"];
  const params: unknown[] = [];

  if (search) {
    params.push(search);
    conditions.push(`name ILIKE '%' || $${params.length} || '%'`);
  }

  const whereClause = conditions.join(" AND ");

  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM brands
     WHERE ${whereClause}`,
    params
  );

  const dataParams = [...params, limit, (page - 1) * limit];

  const result = await pool.query<BrandRow>(
    `SELECT ${BRAND_COLUMNS}
     FROM brands
     WHERE ${whereClause}
     ORDER BY deleted_at DESC
     LIMIT $${dataParams.length - 1}
     OFFSET $${dataParams.length}`,
    dataParams
  );

  return {
    data: result.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

export async function restoreBrand(
  id: string
): Promise<BrandRow | null> {
  const result = await pool.query<BrandRow>(
    `UPDATE brands
     SET deleted_at = NULL,
         is_active = TRUE,
         updated_at = NOW()
     WHERE id = $1 AND deleted_at IS NOT NULL
     RETURNING ${BRAND_COLUMNS}`,
    [id]
  );

  return result.rows[0] ?? null;
}
