
import { pool } from "../config/database.js";

import type {
  ManufacturerRow,
  DeletedManufacturerRow,
} from "../types/manufacturer.types.js";

import type {
  CreateManufacturerInput,
  UpdateManufacturerInput,
} from "../validators/manufacturer.validator.js";

export interface ManufacturerListResult {
  data: ManufacturerRow[];
  total: number;
}

// CREATE
export async function createManufacturer(
  input: CreateManufacturerInput
): Promise<ManufacturerRow> {
  const result = await pool.query<ManufacturerRow>(
    `
      INSERT INTO manufacturers (name)
      VALUES ($1)
      RETURNING id, name, is_active, created_at
    `,
    [input.name]
  );

  return result.rows[0]!;
}

// GET ACTIVE MANUFACTURERS WITH SEARCH AND PAGINATION
export async function findActiveManufacturers(
  search: string,
  page: number,
  limit: number
): Promise<ManufacturerListResult> {
  const offset = (page - 1) * limit;

  const countResult = await pool.query<{ total: number }>(
    `
      SELECT COUNT(*)::INT AS total
      FROM manufacturers
      WHERE is_active = TRUE
        AND deleted_at IS NULL
        AND name ILIKE '%' || $1 || '%'
    `,
    [search]
  );

  const result = await pool.query<ManufacturerRow>(
    `
      SELECT id, name, is_active, created_at
      FROM manufacturers
      WHERE is_active = TRUE
        AND deleted_at IS NULL
        AND name ILIKE '%' || $1 || '%'
      ORDER BY name ASC
      LIMIT $2
      OFFSET $3
    `,
    [search, limit, offset]
  );

  return {
    data: result.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

// GET ONE MANUFACTURER
export async function findManufacturerById(
  id: string
): Promise<ManufacturerRow | null> {
  const result = await pool.query<ManufacturerRow>(
    `
      SELECT id, name, is_active, created_at
      FROM manufacturers
      WHERE id = $1
        AND deleted_at IS NULL
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// UPDATE
export async function updateManufacturer(
  id: string,
  input: UpdateManufacturerInput
): Promise<ManufacturerRow | null> {
  const result = await pool.query<ManufacturerRow>(
    `
      UPDATE manufacturers
      SET
        name = $2,
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NULL
      RETURNING id, name, is_active, created_at
    `,
    [id, input.name]
  );

  return result.rows[0] ?? null;
}

// DEACTIVATE
export async function deactivateManufacturer(
  id: string
): Promise<ManufacturerRow | null> {
  const result = await pool.query<ManufacturerRow>(
    `
      UPDATE manufacturers
      SET
        is_active = FALSE,
        updated_at = NOW()
      WHERE id = $1
        AND is_active = TRUE
        AND deleted_at IS NULL
      RETURNING id, name, is_active, created_at
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// ACTIVATE
export async function activateManufacturer(
  id: string
): Promise<ManufacturerRow | null> {
  const result = await pool.query<ManufacturerRow>(
    `
      UPDATE manufacturers
      SET
        is_active = TRUE,
        updated_at = NOW()
      WHERE id = $1
        AND is_active = FALSE
        AND deleted_at IS NULL
      RETURNING id, name, is_active, created_at
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// SOFT DELETE
export async function softDeleteManufacturer(
  id: string
): Promise<ManufacturerRow | null> {
  const result = await pool.query<ManufacturerRow>(
    `
      UPDATE manufacturers
      SET
        deleted_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NULL
      RETURNING id, name, is_active, created_at
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// GET DELETED MANUFACTURERS
export async function findDeletedManufacturers(): Promise<
  DeletedManufacturerRow[]
> {
  const result = await pool.query<DeletedManufacturerRow>(
    `
      SELECT
        id,
        name,
        is_active,
        created_at,
        deleted_at,
        deleted_by
      FROM manufacturers
      WHERE deleted_at IS NOT NULL
      ORDER BY deleted_at DESC
    `
  );

  return result.rows;
}

// RESTORE
export async function restoreManufacturer(
  id: string
): Promise<ManufacturerRow | null> {
  const result = await pool.query<ManufacturerRow>(
    `
      UPDATE manufacturers
      SET
        deleted_at = NULL,
        deleted_by = NULL,
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NOT NULL
      RETURNING id, name, is_active, created_at
    `,
    [id]
  );

  return result.rows[0] ?? null;
}
