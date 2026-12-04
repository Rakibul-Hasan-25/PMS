
import type { PoolClient } from "pg";

import { createAuditLog } from "./audit-log.repository.js";
import type { CreateAuditLogInput } from "../types/audit-log.types.js";

export async function insertAuditLog(
  client: PoolClient,
  input: CreateAuditLogInput
): Promise<void> {
  await createAuditLog(client, input);
}
