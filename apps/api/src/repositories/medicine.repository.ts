
import { pool } from "../config/database.js";
import type { PoolClient } from "pg";

import type {
  MedicineRow,
  MedicineRecordInput,
  MedicineUpdateRecord,
  MedicineListResult,
  MedicinePagination,
  MasterRecord,
} from "../types/medicine.types.js";

// --------------------------------------------------
// MASTER TABLE DEFINITIONS
// --------------------------------------------------

export type MasterTable =
  | "generic_names"
  | "medicine_strengths"
  | "dosage_forms"
  | "manufacturers"
  | "medicine_categories";

const masterTables: Record<MasterTable, string> = {
  generic_names: "generic_names",
  medicine_strengths: "medicine_strengths",
  dosage_forms: "dosage_forms",
  manufacturers: "manufacturers",
  medicine_categories: "medicine_categories",
};

// --------------------------------------------------
// SHARED MEDICINE SELECT
// --------------------------------------------------

const medicineSelect = `
  SELECT
    m.*,

    gn.name AS generic_name,
    ms.name AS strength,
    df.name AS dosage_form,
    mf.name AS manufacturer,
    mc.name AS category

  FROM medicines m

  LEFT JOIN generic_names gn
    ON gn.id = m.generic_name_id

  JOIN medicine_strengths ms
    ON ms.id = m.strength_id

  JOIN dosage_forms df
    ON df.id = m.dosage_form_id

  LEFT JOIN manufacturers mf
    ON mf.id = m.manufacturer_id

  LEFT JOIN medicine_categories mc
    ON mc.id = m.category_id
`;

// --------------------------------------------------
// FIND ACTIVE MASTER RECORD
// --------------------------------------------------

export async function findActiveLibraryValue(
  table: MasterTable,
  id: string
): Promise<MasterRecord | null> {
  const result = await pool.query<MasterRecord>(
    `
      SELECT id, name
      FROM ${masterTables[table]}
      WHERE id = $1
        AND is_active = TRUE
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// --------------------------------------------------
// FIND MASTER RECORD USING TRANSACTION CLIENT
// --------------------------------------------------

export async function findActiveLibraryValueWithClient(
  client: PoolClient,
  table: MasterTable,
  id: string
): Promise<MasterRecord | null> {
  const result = await client.query<MasterRecord>(
    `
      SELECT id, name
      FROM ${masterTables[table]}
      WHERE id = $1
        AND is_active = TRUE
        AND deleted_at IS NULL
      LIMIT 1
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// --------------------------------------------------
// INTERNAL: FIND MEDICINE USING CLIENT
// --------------------------------------------------

async function findMedicineWithClient(
  client: PoolClient,
  id: string
): Promise<MedicineRow | null> {
  const result = await client.query<MedicineRow>(
    `
      ${medicineSelect}
      WHERE m.id = $1
      LIMIT 1
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// --------------------------------------------------
// CREATE MEDICINE
// --------------------------------------------------

export async function createMedicine(
  client: PoolClient,
  data: MedicineRecordInput
): Promise<MedicineRow> {
  let medicineId: string;

  if (data.product_code !== undefined) {
    const result = await client.query<{ id: string }>(
      `
        INSERT INTO medicines (
          product_code,
          brand_name,
          generic_name_id,
          strength_id,
          dosage_form_id,
          manufacturer_id,
          category_id,
          barcode
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id
      `,
      [
        data.product_code,
        data.brand_name,
        data.generic_name_id,
        data.strength_id,
        data.dosage_form_id,
        data.manufacturer_id,
        data.category_id,
        data.barcode,
      ]
    );

    medicineId = result.rows[0]!.id;
  } else {
    const result = await client.query<{ id: string }>(
      `
        INSERT INTO medicines (
          brand_name,
          generic_name_id,
          strength_id,
          dosage_form_id,
          manufacturer_id,
          category_id,
          barcode
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id
      `,
      [
        data.brand_name,
        data.generic_name_id,
        data.strength_id,
        data.dosage_form_id,
        data.manufacturer_id,
        data.category_id,
        data.barcode,
      ]
    );

    medicineId = result.rows[0]!.id;
  }

  const medicine = await findMedicineWithClient(client, medicineId);

  if (!medicine) {
    throw new Error("MEDICINE_CREATE_FAILED");
  }

  return medicine;
}

// --------------------------------------------------
// FIND MEDICINE BY ID
// --------------------------------------------------

export async function findMedicineById(
  id: string
): Promise<MedicineRow | null> {
  const result = await pool.query<MedicineRow>(
    `
      ${medicineSelect}
      WHERE m.id = $1
        AND m.deleted_at IS NULL
      LIMIT 1
    `,
    [id]
  );

  return result.rows[0] ?? null;
}

// --------------------------------------------------
// FIND AND LOCK MEDICINE
// --------------------------------------------------

export async function findMedicineByIdForUpdate(
  client: PoolClient,
  id: string
): Promise<MedicineRow | null> {
  const lockResult = await client.query<{ id: string }>(
    `
      SELECT id
      FROM medicines
      WHERE id = $1
        AND deleted_at IS NULL
      FOR UPDATE
    `,
    [id]
  );

  if (!lockResult.rows[0]) {
    return null;
  }

  return findMedicineWithClient(client, id);
}

// --------------------------------------------------
// FIND AND LOCK DELETED MEDICINE
// --------------------------------------------------

export async function findDeletedMedicineByIdForUpdate(
  client: PoolClient,
  id: string
): Promise<MedicineRow | null> {
  const lockResult = await client.query<{ id: string }>(
    `
      SELECT id
      FROM medicines
      WHERE id = $1
        AND deleted_at IS NOT NULL
      FOR UPDATE
    `,
    [id]
  );

  if (!lockResult.rows[0]) {
    return null;
  }

  return findMedicineWithClient(client, id);
}

// --------------------------------------------------
// SEARCH AND PAGINATION
// --------------------------------------------------

const medicineSearchCondition = `
  m.deleted_at IS NULL
  AND ($1::boolean = TRUE OR m.is_active = TRUE)
  AND (
    $2 = ''
    OR m.brand_name ILIKE $3
    OR m.product_code ILIKE $3
    OR COALESCE(gn.name, '') ILIKE $3
    OR ms.name ILIKE $3
    OR df.name ILIKE $3
    OR COALESCE(mf.name, '') ILIKE $3
    OR COALESCE(mc.name, '') ILIKE $3
    OR COALESCE(m.barcode, '') ILIKE $3
  )
`;

const medicineJoins = `
  FROM medicines m

  LEFT JOIN generic_names gn
    ON gn.id = m.generic_name_id

  JOIN medicine_strengths ms
    ON ms.id = m.strength_id

  JOIN dosage_forms df
    ON df.id = m.dosage_form_id

  LEFT JOIN manufacturers mf
    ON mf.id = m.manufacturer_id

  LEFT JOIN medicine_categories mc
    ON mc.id = m.category_id
`;

export async function findMedicines(
  search: string,
  page: number,
  limit: number,
  includeInactive: boolean
): Promise<MedicineListResult> {
  const offset = (page - 1) * limit;
  const searchPattern = `%${search}%`;

  const countResult = await pool.query<{ total: string }>(
    `
      SELECT COUNT(*) AS total
      ${medicineJoins}
      WHERE ${medicineSearchCondition}
    `,
    [includeInactive, search, searchPattern]
  );

  const dataResult = await pool.query<MedicineRow>(
    `
      ${medicineSelect}
      WHERE ${medicineSearchCondition}
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT $4
      OFFSET $5
    `,
    [
      includeInactive,
      search,
      searchPattern,
      limit,
      offset,
    ]
  );

  const total = Number(countResult.rows[0]?.total ?? 0);

  const pagination: MedicinePagination = {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  };

  return {
    data: dataResult.rows,
    pagination,
  };
}

// --------------------------------------------------
// UPDATE MEDICINE
// --------------------------------------------------

export async function updateMedicine(
  client: PoolClient,
  id: string,
  data: MedicineUpdateRecord
): Promise<MedicineRow | null> {
  const result = await client.query<{ id: string }>(
    `
      UPDATE medicines
      SET
        product_code = $2,
        brand_name = $3,
        generic_name_id = $4,
        strength_id = $5,
        dosage_form_id = $6,
        manufacturer_id = $7,
        category_id = $8,
        barcode = $9,
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NULL
      RETURNING id
    `,
    [
      id,
      data.product_code,
      data.brand_name,
      data.generic_name_id,
      data.strength_id,
      data.dosage_form_id,
      data.manufacturer_id,
      data.category_id,
      data.barcode,
    ]
  );

  if (!result.rows[0]) {
    return null;
  }

  return findMedicineWithClient(client, id);
}

// --------------------------------------------------
// ACTIVATE / DEACTIVATE MEDICINE
// --------------------------------------------------

export async function setMedicineStatus(
  client: PoolClient,
  id: string,
  isActive: boolean
): Promise<MedicineRow | null> {
  const result = await client.query<{ id: string }>(
    `
      UPDATE medicines
      SET
        is_active = $2,
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NULL
      RETURNING id
    `,
    [id, isActive]
  );

  if (!result.rows[0]) {
    return null;
  }

  return findMedicineWithClient(client, id);
}

// --------------------------------------------------
// SOFT DELETE MEDICINE
// --------------------------------------------------

export async function softDeleteMedicine(
  client: PoolClient,
  id: string
): Promise<MedicineRow | null> {
  const result = await client.query<{ id: string }>(
    `
      UPDATE medicines
      SET
        deleted_at = NOW(),
        deleted_by = NULL,
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NULL
      RETURNING id
    `,
    [id]
  );

  if (!result.rows[0]) {
    return null;
  }

  return findMedicineWithClient(client, id);
}

// --------------------------------------------------
// FIND DELETED MEDICINES
// --------------------------------------------------

export async function findDeletedMedicines(
  search: string,
  page: number,
  limit: number
): Promise<MedicineListResult> {
  const offset = (page - 1) * limit;
  const searchPattern = `%${search}%`;

  const deletedSearchCondition = `
    m.deleted_at IS NOT NULL
    AND (
      $1 = ''
      OR m.brand_name ILIKE $2
      OR m.product_code ILIKE $2
      OR COALESCE(gn.name, '') ILIKE $2
      OR ms.name ILIKE $2
      OR df.name ILIKE $2
      OR COALESCE(mf.name, '') ILIKE $2
      OR COALESCE(mc.name, '') ILIKE $2
      OR COALESCE(m.barcode, '') ILIKE $2
    )
  `;

  const countResult = await pool.query<{ total: string }>(
    `
      SELECT COUNT(*) AS total
      ${medicineJoins}
      WHERE ${deletedSearchCondition}
    `,
    [search, searchPattern]
  );

  const dataResult = await pool.query<MedicineRow>(
    `
      ${medicineSelect}
      WHERE ${deletedSearchCondition}
      ORDER BY m.deleted_at DESC, m.id DESC
      LIMIT $3
      OFFSET $4
    `,
    [search, searchPattern, limit, offset]
  );

  const total = Number(countResult.rows[0]?.total ?? 0);

  return {
    data: dataResult.rows,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

// --------------------------------------------------
// RESTORE MEDICINE
// --------------------------------------------------

export async function restoreMedicine(
  client: PoolClient,
  id: string
): Promise<MedicineRow | null> {
  const result = await client.query<{ id: string }>(
    `
      UPDATE medicines
      SET
        deleted_at = NULL,
        deleted_by = NULL,
        updated_at = NOW()
      WHERE id = $1
        AND deleted_at IS NOT NULL
      RETURNING id
    `,
    [id]
  );

  if (!result.rows[0]) {
    return null;
  }

  return findMedicineWithClient(client, id);
}
