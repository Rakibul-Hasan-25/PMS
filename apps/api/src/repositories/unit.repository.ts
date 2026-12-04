import { pool } from "../config/database.js";
import type { UnitListResult, UnitRow } from "../types/unit.types.js";
import type {
  CreateUnitInput,
  UpdateUnitInput,
} from "../validators/unit.validator.js";

export async function createUnit(
  input: CreateUnitInput
): Promise<UnitRow> {
  const result = await pool.query<UnitRow>(
    `INSERT INTO units (
       code,
       name,
       symbol,
       allows_fraction
     )
     VALUES ($1, $2, $3, $4)
     RETURNING
       id,
       code,
       name,
       symbol,
       allows_fraction,
       is_active,
       created_at,
       updated_at,
       deleted_at`,
    [
      input.code,
      input.name,
      input.symbol ?? null,
      input.allows_fraction ?? false,
    ]
  );

  return result.rows[0]!;
}

export async function listUnits(
  search: string,
  status: "all" | "active" | "inactive",
  page: number,
  limit: number
): Promise<UnitListResult> {
  const offset = (page - 1) * limit;

  const statusClause =
    status === "all" ? "" : "AND is_active = $2";

  const params =
    status === "all"
      ? [search]
      : [search, status === "active"];

  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM units
     WHERE deleted_at IS NULL
       AND (
         code ILIKE '%' || $1 || '%'
         OR name ILIKE '%' || $1 || '%'
         OR COALESCE(symbol, '') ILIKE '%' || $1 || '%'
       )
       ${statusClause}`,
    params
  );

  const rowsResult = await pool.query<UnitRow>(
    `SELECT
       id,
       code,
       name,
       symbol,
       allows_fraction,
       is_active,
       created_at,
       updated_at,
       deleted_at
     FROM units
     WHERE deleted_at IS NULL
       AND (
         code ILIKE '%' || $1 || '%'
         OR name ILIKE '%' || $1 || '%'
         OR COALESCE(symbol, '') ILIKE '%' || $1 || '%'
       )
       ${statusClause}
     ORDER BY name ASC
     LIMIT $${params.length + 1}
     OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );

  return {
    data: rowsResult.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

export async function findUnitById(
  id: string
): Promise<UnitRow | null> {
  const result = await pool.query<UnitRow>(
    `SELECT
       id,
       code,
       name,
       symbol,
       allows_fraction,
       is_active,
       created_at,
       updated_at,
       deleted_at
     FROM units
     WHERE id = $1
       AND deleted_at IS NULL`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function updateUnit(
  id: string,
  input: UpdateUnitInput
): Promise<UnitRow | null> {
  const result = await pool.query<UnitRow>(
    `UPDATE units
     SET
       code = COALESCE($2, code),
       name = COALESCE($3, name),
       symbol = CASE
         WHEN $4::boolean THEN $5
         ELSE symbol
       END,
       allows_fraction = COALESCE($6, allows_fraction),
       updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
     RETURNING
       id,
       code,
       name,
       symbol,
       allows_fraction,
       is_active,
       created_at,
       updated_at,
       deleted_at`,
    [
      id,
      input.code ?? null,
      input.name ?? null,
      Object.hasOwn(input, "symbol"),
      input.symbol ?? null,
      input.allows_fraction ?? null,
    ]
  );

  return result.rows[0] ?? null;
}

export async function setUnitActive(
  id: string,
  isActive: boolean
): Promise<UnitRow | null> {
  const result = await pool.query<UnitRow>(
    `UPDATE units
     SET
       is_active = $2,
       updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
       AND is_active <> $2
     RETURNING
       id,
       code,
       name,
       symbol,
       allows_fraction,
       is_active,
       created_at,
       updated_at,
       deleted_at`,
    [id, isActive]
  );

  return result.rows[0] ?? null;
}

export async function archiveUnit(
  id: string
): Promise<UnitRow | null> {
  const result = await pool.query<UnitRow>(
    `UPDATE units
     SET
       deleted_at = NOW(),
       is_active = FALSE,
       updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
     RETURNING
       id,
       code,
       name,
       symbol,
       allows_fraction,
       is_active,
       created_at,
       updated_at,
       deleted_at`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function listArchivedUnits(): Promise<UnitRow[]> {
  const result = await pool.query<UnitRow>(
    `SELECT
       id,
       code,
       name,
       symbol,
       allows_fraction,
       is_active,
       created_at,
       updated_at,
       deleted_at
     FROM units
     WHERE deleted_at IS NOT NULL
     ORDER BY deleted_at DESC`
  );

  return result.rows;
}

export async function restoreUnit(
  id: string
): Promise<UnitRow | null> {
  const result = await pool.query<UnitRow>(
    `UPDATE units
     SET
       deleted_at = NULL,
       is_active = TRUE,
       updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NOT NULL
     RETURNING
       id,
       code,
       name,
       symbol,
       allows_fraction,
       is_active,
       created_at,
       updated_at,
       deleted_at`,
    [id]
  );

  return result.rows[0] ?? null;
}