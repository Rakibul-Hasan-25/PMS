
import { pool } from "../config/database.js";

import type {
  MedicineStrengthRow,
  DeletedMedicineStrengthRow,
} from "../types/medicine-strength.types.js";

import type {
  CreateMedicineStrengthInput,
  UpdateMedicineStrengthInput,
} from "../validators/medicine-strength.validator.js";

export interface MedicineStrengthListResult {
  data: MedicineStrengthRow[];
  total: number;
}

// CREATE
export async function createMedicineStrength(
  input: CreateMedicineStrengthInput
): Promise<MedicineStrengthRow> {
  const result = await pool.query<MedicineStrengthRow>(
    `
      INSERT INTO medicine_strengths (name)
      VALUES ($1)
      RETURNING
        id,
        name,
        is_active,
        created_at
    `,
    [input.name]
  );

  return result.rows[0]!;
}

// GET ACTIVE MEDICINE STRENGTHS WITH SEARCH AND PAGINATION
export async function findActiveMedicineStrengths(
  search: string,
  page: number,
  limit: number
): Promise<MedicineStrengthListResult> {
  const offset = (page - 1) * limit;

  const countResult = await pool.query<{ total: number }>(
    `
      SELECT COUNT(*)::INT AS total
      FROM medicine_strengths
      WHERE is_active = TRUE
        AND deleted_at IS NULL
        AND name ILIKE '%' || $1 || '%'
    `,
    [search]
  );

  const result = await pool.query<MedicineStrengthRow>(
    `
      SELECT
        id,
        name,
        is_active,
        created_at
      FROM medicine_strengths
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

// GET ONE MEDICINE STRENGTH
export async function findMedicineStrengthById(
  id: string
): Promise<MedicineStrengthRow | null> {
  const result = await pool.query<MedicineStrengthRow>(
    `
      SELECT
        id,
        name,
        is_active,
        created_at
      FROM medicine_strengths
      WHERE id = $1
        AND deleted_at IS NULL
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// UPDATE
export async function updateMedicineStrength(
  id: string,
  input: UpdateMedicineStrengthInput
): Promise<MedicineStrengthRow | null> {
  const result = await pool.query<MedicineStrengthRow>(
    `
      UPDATE medicine_strengths
      SET
        name = $2,
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NULL
      RETURNING
        id,
        name,
        is_active,
        created_at
    `,
    [id, input.name]
  );

  return result.rows[0] ?? null;
}

// DEACTIVATE
export async function deactivateMedicineStrength(
  id: string
): Promise<MedicineStrengthRow | null> {
  const result = await pool.query<MedicineStrengthRow>(
    `
      UPDATE medicine_strengths
      SET
        is_active = FALSE,
        updated_at = NOW()
      WHERE id = $1
        AND is_active = TRUE
        AND deleted_at IS NULL
      RETURNING
        id,
        name,
        is_active,
        created_at
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// ACTIVATE
export async function activateMedicineStrength(
  id: string
): Promise<MedicineStrengthRow | null> {
  const result = await pool.query<MedicineStrengthRow>(
    `
      UPDATE medicine_strengths
      SET
        is_active = TRUE,
        updated_at = NOW()
      WHERE id = $1
        AND is_active = FALSE
        AND deleted_at IS NULL
      RETURNING
        id,
        name,
        is_active,
        created_at
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// SOFT DELETE
export async function softDeleteMedicineStrength(
  id: string
): Promise<MedicineStrengthRow | null> {
  const result = await pool.query<MedicineStrengthRow>(
    `
      UPDATE medicine_strengths
      SET
        deleted_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NULL
      RETURNING
        id,
        name,
        is_active,
        created_at
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// GET DELETED MEDICINE STRENGTHS
export async function findDeletedMedicineStrengths(): Promise<
  DeletedMedicineStrengthRow[]
> {
  const result = await pool.query<DeletedMedicineStrengthRow>(
    `
      SELECT
        id,
        name,
        is_active,
        created_at,
        deleted_at,
        deleted_by
      FROM medicine_strengths
      WHERE deleted_at IS NOT NULL
      ORDER BY deleted_at DESC
    `
  );

  return result.rows;
}

// RESTORE
export async function restoreMedicineStrength(
  id: string
): Promise<MedicineStrengthRow | null> {
  const result = await pool.query<MedicineStrengthRow>(
    `
      UPDATE medicine_strengths
      SET
        deleted_at = NULL,
        deleted_by = NULL,
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NOT NULL
      RETURNING
        id,
        name,
        is_active,
        created_at
    `,
    [id]
  );

  return result.rows[0] ?? null;
}
