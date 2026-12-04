
import { pool } from "../config/database.js";

import type {
  MedicineCategoryRow,
  DeletedMedicineCategoryRow,
} from "../types/medicine-category.types.js";

import type {
  CreateMedicineCategoryInput,
  UpdateMedicineCategoryInput,
} from "../validators/medicine-category.validator.js";

export interface MedicineCategoryListResult {
  data: MedicineCategoryRow[];
  total: number;
}

// CREATE
export async function createMedicineCategory(
  input: CreateMedicineCategoryInput
): Promise<MedicineCategoryRow> {
  const result = await pool.query<MedicineCategoryRow>(
    `
      INSERT INTO medicine_categories (name)
      VALUES ($1)
      RETURNING id, name, is_active, created_at
    `,
    [input.name]
  );

  return result.rows[0]!;
}

// GET ACTIVE CATEGORIES WITH SEARCH AND PAGINATION
export async function findActiveMedicineCategories(
  search: string,
  page: number,
  limit: number
): Promise<MedicineCategoryListResult> {
  const offset = (page - 1) * limit;

  const countResult = await pool.query<{ total: number }>(
    `
      SELECT COUNT(*)::INT AS total
      FROM medicine_categories
      WHERE is_active = TRUE
        AND deleted_at IS NULL
        AND name ILIKE '%' || $1 || '%'
    `,
    [search]
  );

  const result = await pool.query<MedicineCategoryRow>(
    `
      SELECT id, name, is_active, created_at
      FROM medicine_categories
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

// GET ONE CATEGORY
export async function findMedicineCategoryById(
  id: string
): Promise<MedicineCategoryRow | null> {
  const result = await pool.query<MedicineCategoryRow>(
    `
      SELECT id, name, is_active, created_at
      FROM medicine_categories
      WHERE id = $1
        AND deleted_at IS NULL
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// UPDATE
export async function updateMedicineCategory(
  id: string,
  input: UpdateMedicineCategoryInput
): Promise<MedicineCategoryRow | null> {
  const result = await pool.query<MedicineCategoryRow>(
    `
      UPDATE medicine_categories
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
export async function deactivateMedicineCategory(
  id: string
): Promise<MedicineCategoryRow | null> {
  const result = await pool.query<MedicineCategoryRow>(
    `
      UPDATE medicine_categories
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
export async function activateMedicineCategory(
  id: string
): Promise<MedicineCategoryRow | null> {
  const result = await pool.query<MedicineCategoryRow>(
    `
      UPDATE medicine_categories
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
export async function softDeleteMedicineCategory(
  id: string
): Promise<MedicineCategoryRow | null> {
  const result = await pool.query<MedicineCategoryRow>(
    `
      UPDATE medicine_categories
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

// GET DELETED CATEGORIES
export async function findDeletedMedicineCategories(): Promise<
  DeletedMedicineCategoryRow[]
> {
  const result = await pool.query<DeletedMedicineCategoryRow>(
    `
      SELECT
        id,
        name,
        is_active,
        created_at,
        deleted_at,
        deleted_by
      FROM medicine_categories
      WHERE deleted_at IS NOT NULL
      ORDER BY deleted_at DESC
    `
  );

  return result.rows;
}

// RESTORE
export async function restoreMedicineCategory(
  id: string
): Promise<MedicineCategoryRow | null> {
  const result = await pool.query<MedicineCategoryRow>(
    `
      UPDATE medicine_categories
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
