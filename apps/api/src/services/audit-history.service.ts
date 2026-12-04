
import {
  findRecordHistory,
  findAuditLogs,
  type AuditLogFilters,
} from "../repositories/audit-log.repository.js";

export async function getRecordHistory(
  tableName: string,
  recordId: string,
  page: number,
  limit: number
) {
  const result = await findRecordHistory(
    tableName,
    recordId,
    page,
    limit
  );

  return {
    data: result.data,
    pagination: {
      page,
      limit,
      total: result.total,
      totalPages: Math.ceil(result.total / limit),
    },
  };
}

export async function getAuditLogs(filters: AuditLogFilters) {
  const result = await findAuditLogs(filters);

  return {
    data: result.data,
    pagination: {
      page: filters.page,
      limit: filters.limit,
      total: result.total,
      totalPages: Math.ceil(result.total / filters.limit),
    },
  };
}
