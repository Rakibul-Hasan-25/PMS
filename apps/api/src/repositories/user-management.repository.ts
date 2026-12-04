
import type { PoolClient } from "pg";
import { pool } from "../config/database.js";

export type AccountStatus = "ACTIVE" | "SUSPENDED";

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  email_verified: boolean;
  created_at: Date;
  role_id: string | null;
  role_code: string | null;
  role_name: string | null;
  is_owner: boolean;
  account_status: AccountStatus;
  suspension_reason: string | null;
  suspended_at: Date | null;
  reactivated_at: Date | null;
}

export interface UserListResult {
  users: ManagedUser[];
  total: number;
}

export async function listUsers(
  limit = 50,
  offset = 0
): Promise<UserListResult> {
  const result = await pool.query(
    `
    SELECT
      u.id,
      u.name,
      u.email,
      u."emailVerified" AS email_verified,
      u."createdAt" AS created_at,
      r.id AS role_id,
      r.code AS role_code,
      r.name AS role_name,
      COALESCE(r.is_owner, FALSE) AS is_owner,
      COALESCE(uas.status, 'ACTIVE') AS account_status,
      uas.suspension_reason,
      uas.suspended_at,
      uas.reactivated_at,
      COUNT(*) OVER() AS total_count
    FROM "user" u
    LEFT JOIN user_roles ur
      ON ur.user_id = u.id
    LEFT JOIN roles r
      ON r.id = ur.role_id
    LEFT JOIN user_account_status uas
      ON uas.user_id = u.id
    ORDER BY u."createdAt" DESC
    LIMIT $1 OFFSET $2
    `,
    [limit, offset]
  );

  return {
    users: result.rows.map(({ total_count, ...user }) => user),
    total: Number(result.rows[0]?.total_count ?? 0),
  };
}

export async function findManagedUserById(
  userId: string
): Promise<ManagedUser | null> {
  const result = await pool.query(
    `
    SELECT
      u.id,
      u.name,
      u.email,
      u."emailVerified" AS email_verified,
      u."createdAt" AS created_at,
      r.id AS role_id,
      r.code AS role_code,
      r.name AS role_name,
      COALESCE(r.is_owner, FALSE) AS is_owner,
      COALESCE(uas.status, 'ACTIVE') AS account_status,
      uas.suspension_reason,
      uas.suspended_at,
      uas.reactivated_at
    FROM "user" u
    LEFT JOIN user_roles ur
      ON ur.user_id = u.id
    LEFT JOIN roles r
      ON r.id = ur.role_id
    LEFT JOIN user_account_status uas
      ON uas.user_id = u.id
    WHERE u.id = $1
    `,
    [userId]
  );

  return result.rows[0] ?? null;
}

export async function findManagedUserByEmail(
  email: string
): Promise<ManagedUser | null> {
  const result = await pool.query(
    `
    SELECT
      u.id,
      u.name,
      u.email,
      u."emailVerified" AS email_verified,
      u."createdAt" AS created_at,
      r.id AS role_id,
      r.code AS role_code,
      r.name AS role_name,
      COALESCE(r.is_owner, FALSE) AS is_owner,
      COALESCE(uas.status, 'ACTIVE') AS account_status,
      uas.suspension_reason,
      uas.suspended_at,
      uas.reactivated_at
    FROM "user" u
    LEFT JOIN user_roles ur
      ON ur.user_id = u.id
    LEFT JOIN roles r
      ON r.id = ur.role_id
    LEFT JOIN user_account_status uas
      ON uas.user_id = u.id
    WHERE LOWER(u.email) = LOWER($1)
    `,
    [email]
  );

  return result.rows[0] ?? null;
}


export async function updateUserAccountStatus(
  client: PoolClient,
  input: {
    userId: string;
    status: AccountStatus;
    changedBy: string;
    reason?: string | null;
  }
): Promise<string> {
  const isSuspended = input.status === "SUSPENDED";

  const result = await client.query<{ id: string }>(
    `
    INSERT INTO user_account_status (
      user_id,
      status,
      suspension_reason,
      changed_by,
      suspended_at,
      reactivated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (user_id)
    DO UPDATE SET
      status = EXCLUDED.status,
      suspension_reason = EXCLUDED.suspension_reason,
      changed_by = EXCLUDED.changed_by,
      suspended_at = EXCLUDED.suspended_at,
      reactivated_at = EXCLUDED.reactivated_at,
      updated_at = NOW()
    RETURNING id
    `,
    [
      input.userId,
      input.status,
      isSuspended ? input.reason ?? null : null,
      input.changedBy,
      isSuspended ? new Date() : null,
      isSuspended ? null : new Date(),
    ]
  );

  const statusRecord = result.rows[0];

  if (!statusRecord) {
    throw new Error("Could not update user account status.");
  }

  return statusRecord.id;
}


export async function deleteUserSessions(
  client: PoolClient,
  userId: string
): Promise<void> {
  await client.query(
    `
    DELETE FROM "session"
    WHERE "userId" = $1
    `,
    [userId]
  );
}

export async function findUserAccountStatus(
  userId: string
): Promise<AccountStatus> {
  const result = await pool.query(
    `
    SELECT status
    FROM user_account_status
    WHERE user_id = $1
    `,
    [userId]
  );

  // Users without a status record are active by default.
  return result.rows[0]?.status ?? "ACTIVE";
}
