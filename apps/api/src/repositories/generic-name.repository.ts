
import { pool } from "../config/database.js";
import type { GenericNameRow } from "../types/generic-name.types.js";
import type {
    DeletedGenericNameRow,
  } from "../types/generic-name.types.js";

  export interface GenericNameListResult {
    data: GenericNameRow[];
    total: number;
  }
  
  export async function findActiveGenericNames(
    search: string,
    page: number,
    limit: number
  ): Promise<GenericNameListResult> {
    const offset = (page - 1) * limit;
  
    const countResult = await pool.query<{ total: number }>(
      `
        SELECT COUNT(*)::INT AS total
        FROM generic_names
        WHERE is_active = TRUE
          AND deleted_at IS NULL
          AND name ILIKE '%' || $1 || '%'
      `,
      [search]
    );
  
    const result = await pool.query<GenericNameRow>(
      `
        SELECT
          id,
          name,
          is_active,
          created_at
        FROM generic_names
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

export async function createGenericName(name: string): Promise<GenericNameRow> {
  const result = await pool.query<GenericNameRow>(
    `
      INSERT INTO generic_names (name)
      VALUES ($1)
      RETURNING
        id,
        name,
        is_active,
        created_at
    `,
    [name]
  );

  const createdGenericName = result.rows[0];

  if (!createdGenericName) {
    throw new Error("Failed to create generic name");
  }

  return createdGenericName;
}
export async function updateGenericName(
    id: string,
    name: string
  ): Promise<GenericNameRow | null> {
    const result = await pool.query<GenericNameRow>(
      `
        UPDATE generic_names
        SET
          name = $1,
          updated_at = NOW()
        WHERE id = $2
          AND deleted_at IS NULL
        RETURNING
          id,
          name,
          is_active,
          created_at
      `,
      [name, id]
    );
  
    return result.rows[0] ?? null;
  }
  export async function deactivateGenericName(
    id: string
  ): Promise<GenericNameRow | null> {
    const result = await pool.query<GenericNameRow>(
      `
        UPDATE generic_names
        SET
          is_active = FALSE,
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
  export async function activateGenericName(
    id: string
  ): Promise<GenericNameRow | null> {
    const result = await pool.query<GenericNameRow>(
      `
        UPDATE generic_names
        SET
          is_active = TRUE,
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
  export async function softDeleteGenericName(
    id: string
  ): Promise<GenericNameRow | null> {
    const result = await pool.query<GenericNameRow>(
      `
        UPDATE generic_names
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
  export async function restoreGenericName(
    id: string
  ): Promise<GenericNameRow | null> {
    const result = await pool.query<GenericNameRow>(
      `
        UPDATE generic_names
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
  export async function findDeletedGenericNames(): Promise<
  DeletedGenericNameRow[]
> {
  const result = await pool.query<DeletedGenericNameRow>(
    `
      SELECT
        id,
        name,
        is_active,
        created_at,
        deleted_at,
        deleted_by
      FROM generic_names
      WHERE deleted_at IS NOT NULL
      ORDER BY deleted_at DESC
    `
  );

  return result.rows;
}
