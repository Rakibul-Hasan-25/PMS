import type { Request, Response } from "express";
import * as service from "../services/stock-count.service.js";
import { createStockCountSchema, rejectStockCountSchema, stockCountIdSchema, stockCountItemIdSchema, stockCountListSchema, updateStockCountItemSchema } from "../validators/stock-count.validator.js";

function handleError(res: Response, error: unknown) {
  if (error instanceof service.StockCountError) return res.status(error.statusCode).json({ success: false, message: error.message });
  console.error("Stock count error:", error);
  return res.status(500).json({ success: false, message: "Internal server error." });
}

function parseId(req: Request, res: Response): string | null {
  const parsed = stockCountIdSchema.safeParse(req.params);
  if (!parsed.success) { res.status(400).json({ success: false, message: "Invalid stock count ID.", errors: parsed.error.issues }); return null; }
  return parsed.data.id;
}

export async function createStockCountController(req: Request, res: Response) {
  const parsed = createStockCountSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Validation failed.", errors: parsed.error.issues });
  if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." });
  try { return res.status(201).json({ success: true, data: await service.create(parsed.data, req.authUser.id) }); } catch (error) { return handleError(res, error); }
}

export async function listStockCountsController(req: Request, res: Response) {
  const parsed = stockCountListSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ success: false, message: "Invalid query parameters.", errors: parsed.error.issues });
  try {
    const result = await service.list(parsed.data.status, parsed.data.page, parsed.data.limit);
    return res.json({ success: true, data: result.data, pagination: { page: parsed.data.page, limit: parsed.data.limit, total: result.total, totalPages: Math.ceil(result.total / parsed.data.limit) } });
  } catch (error) { return handleError(res, error); }
}

export async function getStockCountController(req: Request, res: Response) {
  const id = parseId(req, res); if (!id) return;
  try { const data = await service.get(id); return data ? res.json({ success: true, data }) : res.status(404).json({ success: false, message: "Stock count not found." }); } catch (error) { return handleError(res, error); }
}

export async function updateStockCountItemController(req: Request, res: Response) {
  const ids = stockCountItemIdSchema.safeParse(req.params);
  const body = updateStockCountItemSchema.safeParse(req.body);
  if (!ids.success || !body.success) return res.status(400).json({ success: false, message: "Validation failed.", errors: [...(ids.success ? [] : ids.error.issues), ...(body.success ? [] : body.error.issues)] });
  if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." });
  try { return res.json({ success: true, data: await service.updateItem(ids.data.id, ids.data.itemId, body.data, req.authUser.id) }); } catch (error) { return handleError(res, error); }
}

async function action(req: Request, res: Response, kind: "start" | "submit" | "approve" | "reject" | "cancel" | "post") {
  const id = parseId(req, res); if (!id) return;
  if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." });
  const parsed = kind === "reject" ? rejectStockCountSchema.safeParse(req.body) : null;
  if (parsed && !parsed.success) return res.status(400).json({ success: false, message: "Validation failed.", errors: parsed.error.issues });
  try {
    const data = kind === "post" ? await service.post(id, req.authUser.id) : await service.transition(id, kind, req.authUser.id, parsed?.data.rejection_reason);
    return res.json({ success: true, data });
  } catch (error) { return handleError(res, error); }
}

export const startStockCountController = (req: Request, res: Response) => action(req, res, "start");
export const submitStockCountController = (req: Request, res: Response) => action(req, res, "submit");
export const approveStockCountController = (req: Request, res: Response) => action(req, res, "approve");
export const rejectStockCountController = (req: Request, res: Response) => action(req, res, "reject");
export const cancelStockCountController = (req: Request, res: Response) => action(req, res, "cancel");
export const postStockCountController = (req: Request, res: Response) => action(req, res, "post");
