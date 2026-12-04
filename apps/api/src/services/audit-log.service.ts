import type { PoolClient } from "pg";

import type { CreateAuditLogInput } from "../types/audit-log.types.js";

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
        $1, $2, $3, $4, $5, $6, $7, $8, $9
      )
    `,
    [
      input.tableName,
      input.recordId,
      input.action,
      input.oldValues ?? null,
      input.newValues ?? null,
      input.performedBy ?? null,
      input.performedRole ?? null,
      input.permissionUsed ?? null,
      input.ipAddress ?? null,
    ]
  );
}