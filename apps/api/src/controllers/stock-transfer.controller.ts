import type { Request, Response } from "express";
import { z } from "zod";
import * as service from "../services/stock-transfer.service.js";
import { createTransferSchema, rejectTransferSchema, transferIdSchema } from "../validators/inventory.validator.js";

const listSchema = z.object({
  status: z.enum(["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED", "IN_TRANSIT", "COMPLETED", "CANCELLED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
function handleError(res: Response, error: unknown) {
  if (error instanceof service.TransferError) return res.status(error.statusCode).json({ success: false, message: error.message });
  console.error("Stock transfer error:", error);
  return res.status(500).json({ success: false, message: "Internal server error." });
}
function parseId(req: Request, res: Response): string | null {
  const parsed = transferIdSchema.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ success: false, message: "Invalid transfer ID.", errors: parsed.error.issues }); return null; }
  return parsed.data.id;
}
export async function createTransferController(req: Request, res: Response) {
  const parsed = createTransferSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Validation failed.", errors: parsed.error.issues });
  if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." });
  try { return res.status(201).json({ success: true, data: await service.create(parsed.data, req.authUser.id) }); } catch (error) { return handleError(res, error); }
}
export async function listTransfersController(req: Request, res: Response) {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid query parameters.", errors: parsed.error.issues });
  try {
    const result = await service.list(parsed.data.status, parsed.data.page, parsed.data.limit);
    return res.json({ success: true, data: result.data, pagination: { page: parsed.data.page, limit: parsed.data.limit, total: result.total, totalPages: Math.ceil(result.total / parsed.data.limit) } });
  } catch (error) { return handleError(res, error); }
}
export async function getTransferController(req: Request, res: Response) {
  const id = parseId(req, res); if (!id) return;
  try { const data = await service.get(id); return data ? res.json({ success: true, data }) : res.status(404).json({ success: false, message: "Transfer not found." }); } catch (error) { return handleError(res, error); }
}
async function action(req: Request, res: Response, kind: "submit" | "approve" | "reject" | "cancel" | "dispatch" | "complete") {
  const id = parseId(req, res); if (!id) return;
  if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." });
  const parsed = kind === "reject" ? rejectTransferSchema.safeParse(req.body) : null;
  if (parsed && !parsed.success) return res.status(400).json({ success: false, message: "Validation failed.", errors: parsed.error.issues });
  try {
    const data = kind === "dispatch" ? await service.dispatch(id, req.authUser.id) : kind === "complete" ? await service.complete(id, req.authUser.id) : await service.transition(id, kind, req.authUser.id, parsed?.data.rejection_reason);
    return res.json({ success: true, data });
  } catch (error) { return handleError(res, error); }
}
export const submitTransferController = (req: Request, res: Response) => action(req, res, "submit");
export const approveTransferController = (req: Request, res: Response) => action(req, res, "approve");
export const rejectTransferController = (req: Request, res: Response) => action(req, res, "reject");
export const cancelTransferController = (req: Request, res: Response) => action(req, res, "cancel");
export const dispatchTransferController = (req: Request, res: Response) => action(req, res, "dispatch");
export const completeTransferController = (req: Request, res: Response) => action(req, res, "complete");
