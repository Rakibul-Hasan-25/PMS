
import { pool } from "../config/database.js";

import type {
  DosageFormRow,
  DeletedDosageFormRow,
} from "../types/dosage-form.types.js";

import type {
  CreateDosageFormInput,
  UpdateDosageFormInput,
} from "../validators/dosage-form.validator.js";

export interface DosageFormListResult {
  data: DosageFormRow[];
  total: number;
}

// CREATE
export async function createDosageForm(
  input: CreateDosageFormInput
): Promise<DosageFormRow> {
  const result = await pool.query<DosageFormRow>(
    `
      INSERT INTO dosage_forms (name)
      VALUES ($1)
      RETURNING id, name, is_active, created_at
    `,
    [input.name]
  );

  return result.rows[0]!;
}

// GET ACTIVE DOSAGE FORMS WITH SEARCH AND PAGINATION
export async function findActiveDosageForms(
  search: string,
  page: number,
  limit: number
): Promise<DosageFormListResult> {
  const offset = (page - 1) * limit;

  const countResult = await pool.query<{ total: number }>(
    `
      SELECT COUNT(*)::INT AS total
      FROM dosage_forms
      WHERE is_active = TRUE
        AND deleted_at IS NULL
        AND name ILIKE '%' || $1 || '%'
    `,
    [search]
  );

  const result = await pool.query<DosageFormRow>(
    `
      SELECT id, name, is_active, created_at
      FROM dosage_forms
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

// GET ONE DOSAGE FORM
export async function findDosageFormById(
  id: string
): Promise<DosageFormRow | null> {
  const result = await pool.query<DosageFormRow>(
    `
      SELECT id, name, is_active, created_at
      FROM dosage_forms
      WHERE id = $1
        AND deleted_at IS NULL
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// UPDATE
export async function updateDosageForm(
  id: string,
  input: UpdateDosageFormInput
): Promise<DosageFormRow | null> {
  const result = await pool.query<DosageFormRow>(
    `
      UPDATE dosage_forms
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
export async function deactivateDosageForm(
  id: string
): Promise<DosageFormRow | null> {
  const result = await pool.query<DosageFormRow>(
    `
      UPDATE dosage_forms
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
export async function activateDosageForm(
  id: string
): Promise<DosageFormRow | null> {
  const result = await pool.query<DosageFormRow>(
    `
      UPDATE dosage_forms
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
export async function softDeleteDosageForm(
  id: string
): Promise<DosageFormRow | null> {
  const result = await pool.query<DosageFormRow>(
    `
      UPDATE dosage_forms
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

// GET DELETED DOSAGE FORMS
export async function findDeletedDosageForms(): Promise<
  DeletedDosageFormRow[]
> {
  const result = await pool.query<DeletedDosageFormRow>(
    `
      SELECT
        id,
        name,
        is_active,
        created_at,
        deleted_at,
        deleted_by
      FROM dosage_forms
      WHERE deleted_at IS NOT NULL
      ORDER BY deleted_at DESC
    `
  );

  return result.rows;
}

// RESTORE
export async function restoreDosageForm(
  id: string
): Promise<DosageFormRow | null> {
  const result = await pool.query<DosageFormRow>(
    `
      UPDATE dosage_forms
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
