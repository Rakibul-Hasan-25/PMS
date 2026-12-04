
import type { Request, Response } from "express";

import {
  auditHistoryParamsSchema,
  auditHistoryQuerySchema,
  auditLogListQuerySchema,
} from "../validators/audit-log.validator.js";

import {
  getRecordHistory,
  getAuditLogs,
} from "../services/audit-history.service.js";

export async function getAuditHistory(
  req: Request,
  res: Response
): Promise<void> {
  const paramsResult = auditHistoryParamsSchema.safeParse({
    recordId: req.params.recordId,
  });

  if (!paramsResult.success) {
    res.status(400).json({
      success: false,
      message: "Invalid record ID.",
      errors: paramsResult.error.flatten(),
    });
    return;
  }

  const queryResult = auditHistoryQuerySchema.safeParse(req.query);

  if (!queryResult.success) {
    res.status(400).json({
      success: false,
      message: "Invalid pagination parameters.",
      errors: queryResult.error.flatten(),
    });
    return;
  }

  try {
    const { recordId } = paramsResult.data;
    const { page, limit } = queryResult.data;

    const result = await getRecordHistory(
      "medicines",
      recordId,
      page,
      limit
    );

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Failed to retrieve medicine audit history:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve medicine audit history.",
    });
  }
}

export async function listAuditLogsController(
  req: Request,
  res: Response
): Promise<void> {
  const queryResult = auditLogListQuerySchema.safeParse(req.query);

  if (!queryResult.success) {
    res.status(400).json({
      success: false,
      message: "Invalid audit-log filters.",
      errors: queryResult.error.flatten(),
    });
    return;
  }

  try {
    const { page, limit, tableName, action, performedBy, from, to } =
      queryResult.data;
    const result = await getAuditLogs({
      page,
      limit,
      ...(tableName !== undefined ? { tableName } : {}),
      ...(action !== undefined ? { action } : {}),
      ...(performedBy !== undefined ? { performedBy } : {}),
      ...(from !== undefined ? { from } : {}),
      ...(to !== undefined ? { to } : {}),
    });

    res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Failed to retrieve audit logs:", error);

    res.status(500).json({
      success: false,
      message: "Failed to retrieve audit logs.",
    });
  }
}
