
import { pool } from "../config/database.js";
import type { PoolClient } from "pg";
import type { CreateAuditLogInput } from "../types/audit-log.types.js";

export interface AuditLogRecord {
  id: string;
  table_name: string;
  record_id: string;
  action: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  performed_by: string | null;
  performed_role: string | null;
  permission_used: string | null;
  performed_at: Date;
  ip_address: string | null;
}

export interface AuditLogListRecord extends AuditLogRecord {
  performed_by_name: string | null;
  performed_by_email: string | null;
}

export interface AuditLogFilters {
  page: number;
  limit: number;
  tableName?: string;
  action?: string;
  performedBy?: string;
  from?: Date;
  to?: Date;
}

// Existing transactional audit writer.
export async function createAuditLog(
  client: PoolClient,
  input: CreateAuditLogInput
): Promise<void> {
  await client.query(
    `
    INSERT INTO audit_logs (
      table_name,
      record_id,
      action,
      old_values,
      new_values,
      performed_by,
      performed_role,
      permission_used,
      ip_address
    )
    VALUES (
      $1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9
    )
    `,
    [
      input.tableName,
      input.recordId,
      input.action,
      input.oldValues == null
        ? null
        : JSON.stringify(input.oldValues),
      input.newValues == null
        ? null
        : JSON.stringify(input.newValues),
      input.performedBy ?? null,
      input.performedRole ?? null,
      input.permissionUsed ?? null,
      input.ipAddress ?? null,
    ]
  );
}

// Retrieve the history of one specific record.
export async function findRecordHistory(
  tableName: string,
  recordId: string,
  page: number,
  limit: number
): Promise<{
  data: AuditLogRecord[];
  total: number;
}> {
  const offset = (page - 1) * limit;

  const countResult = await pool.query<{ total: string }>(
    `
    SELECT COUNT(*) AS total
    FROM audit_logs
    WHERE table_name = $1
      AND record_id = $2
    `,
    [tableName, recordId]
  );

  const dataResult = await pool.query<AuditLogRecord>(
    `
    SELECT
      id,
      table_name,
      record_id,
      action,
      old_values,
      new_values,
      performed_by,
      performed_role,
      permission_used,
      performed_at,
      host(ip_address) AS ip_address
    FROM audit_logs
    WHERE table_name = $1
      AND record_id = $2
    ORDER BY performed_at DESC, id DESC
    LIMIT $3 OFFSET $4
    `,
    [tableName, recordId, limit, offset]
  );

  return {
    data: dataResult.rows,
    total: Number(countResult.rows[0]?.total ?? 0),
  };
}

// Retrieve general audit history with optional filters.
export async function findAuditLogs(
  filters: AuditLogFilters
): Promise<{
  data: AuditLogListRecord[];
  total: number;
}> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  function addFilter(
    expression: string,
    value: unknown
  ): void {
    values.push(value);
    conditions.push(`${expression} $${values.length}`);
  }

  if (filters.tableName) {
    addFilter("al.table_name =", filters.tableName);
  }

  if (filters.action) {
    addFilter("al.action =", filters.action);
  }

  if (filters.performedBy) {
    addFilter("al.performed_by =", filters.performedBy);
  }

  if (filters.from) {
    addFilter("al.performed_at >=", filters.from);
  }

  if (filters.to) {
    addFilter("al.performed_at <=", filters.to);
  }

  const whereClause = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  const countResult = await pool.query<{ total: string }>(
    `
    SELECT COUNT(*) AS total
    FROM audit_logs al
    ${whereClause}
    `,
    values
  );

  const total = Number(countResult.rows[0]?.total ?? 0);
  const offset = (filters.page - 1) * filters.limit;

  const dataValues = [...values];
  dataValues.push(filters.limit);
  const limitParameter = dataValues.length;

  dataValues.push(offset);
  const offsetParameter = dataValues.length;

  const dataResult = await pool.query<AuditLogListRecord>(
    `
    SELECT
      al.id,
      al.table_name,
      al.record_id,
      al.action,
      al.old_values,
      al.new_values,
      al.performed_by,
      al.performed_role,
      al.permission_used,
      al.performed_at,
      host(al.ip_address) AS ip_address,
      u.name AS performed_by_name,
      u.email AS performed_by_email
    FROM audit_logs al
    LEFT JOIN "user" u
      ON u.id = al.performed_by
    ${whereClause}
    ORDER BY al.performed_at DESC, al.id DESC
    LIMIT $${limitParameter}
    OFFSET $${offsetParameter}
    `,
    dataValues
  );

  return {
    data: dataResult.rows,
    total,
  };
}
