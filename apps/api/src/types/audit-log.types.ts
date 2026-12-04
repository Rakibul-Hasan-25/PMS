export type AuditAction =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "RESTORE"
  | "ACTIVATE"
  | "DEACTIVATE";

export interface CreateAuditLogInput {
  tableName: string;
  recordId: string;
  action: AuditAction;

  oldValues?: Record<string, unknown> | null;
  newValues?: Record<string, unknown> | null;

  performedBy?: string | null;
  performedRole?: string | null;
  permissionUsed?: string | null;

  ipAddress?: string | null;
}