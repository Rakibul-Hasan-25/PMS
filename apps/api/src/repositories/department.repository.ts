import { pool } from "../config/database.js";

import type {
  DepartmentListResult,
  DepartmentRow,
} from "../types/department.types.js";

import type {
  CreateDepartmentInput,
  UpdateDepartmentInput,
} from "../validators/department.validator.js";

export async function createDepartment(
  input: CreateDepartmentInput
): Promise<DepartmentRow> {
  const result = await pool.query<DepartmentRow>(
    `INSERT INTO departments (code, name, description)
     VALUES ($1, $2, $3)
     RETURNING id, code, name, description,
               is_active, created_at, updated_at, deleted_at`,
    [input.code, input.name, input.description ?? null]
  );

  return result.rows[0]!;
}

export async function listDepartments(
  search: string,
  status: "all" | "active" | "inactive",
  page: number,
  limit: number
): Promise<DepartmentListResult> {
  const offset = (page - 1) * limit;

  const statusClause =
    status === "all" ? "" : "AND is_active = $2";

  const params =
    status === "all"
      ? [search]
      : [search, status === "active"];

  const count = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM departments
     WHERE deleted_at IS NULL
       AND (
         code ILIKE '%' || $1 || '%'
         OR name ILIKE '%' || $1 || '%'
       )
       ${statusClause}`,
    params
  );

  const rows = await pool.query<DepartmentRow>(
    `SELECT
       id, code, name, description,
       is_active, created_at, updated_at, deleted_at
     FROM departments
     WHERE deleted_at IS NULL
       AND (
         code ILIKE '%' || $1 || '%'
         OR name ILIKE '%' || $1 || '%'
       )
       ${statusClause}
     ORDER BY name ASC
     LIMIT $${params.length + 1}
     OFFSET $${params.length + 2}`,
    [...params, limit, offset]
  );

  return {
    data: rows.rows,
    total: count.rows[0]?.total ?? 0,
  };
}

export async function findDepartmentById(
  id: string
): Promise<DepartmentRow | null> {
  const result = await pool.query<DepartmentRow>(
    `SELECT
       id, code, name, description,
       is_active, created_at, updated_at, deleted_at
     FROM departments
     WHERE id = $1
       AND deleted_at IS NULL`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function updateDepartment(
  id: string,
  input: UpdateDepartmentInput
): Promise<DepartmentRow | null> {
  const result = await pool.query<DepartmentRow>(
    `UPDATE departments SET
       code = COALESCE($2, code),
       name = COALESCE($3, name),
       description = CASE
         WHEN $4::boolean THEN $5
         ELSE description
       END,
       updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
     RETURNING
       id, code, name, description,
       is_active, created_at, updated_at, deleted_at`,
    [
      id,
      input.code ?? null,
      input.name ?? null,
      Object.hasOwn(input, "description"),
      input.description ?? null,
    ]
  );

  return result.rows[0] ?? null;
}

export async function setDepartmentActive(
  id: string,
  isActive: boolean
): Promise<DepartmentRow | null> {
  const result = await pool.query<DepartmentRow>(
    `UPDATE departments
     SET is_active = $2,
         updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
       AND is_active <> $2
     RETURNING
       id, code, name, description,
       is_active, created_at, updated_at, deleted_at`,
    [id, isActive]
  );

  return result.rows[0] ?? null;
}

export async function archiveDepartment(
  id: string
): Promise<DepartmentRow | null> {
  const result = await pool.query<DepartmentRow>(
    `UPDATE departments
     SET deleted_at = NOW(),
         is_active = FALSE,
         updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NULL
     RETURNING
       id, code, name, description,
       is_active, created_at, updated_at, deleted_at`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function listArchivedDepartments(): Promise<
  DepartmentRow[]
> {
  const result = await pool.query<DepartmentRow>(
    `SELECT
       id, code, name, description,
       is_active, created_at, updated_at, deleted_at
     FROM departments
     WHERE deleted_at IS NOT NULL
     ORDER BY deleted_at DESC`
  );

  return result.rows;
}

export async function restoreDepartment(
  id: string
): Promise<DepartmentRow | null> {
  const result = await pool.query<DepartmentRow>(
    `UPDATE departments
     SET deleted_at = NULL,
         is_active = TRUE,
         updated_at = NOW()
     WHERE id = $1
       AND deleted_at IS NOT NULL
     RETURNING
       id, code, name, description,
       is_active, created_at, updated_at, deleted_at`,
    [id]
  );

  return result.rows[0] ?? null;
}