import type { Request, Response } from "express";
import * as service from "../services/inventory.service.js";
import * as locations from "../services/inventory-location.service.js";
import { balanceListQuerySchema, batchListQuerySchema, createLocationSchema, expiryAlertQuerySchema, locationIdSchema, locationListQuerySchema, movementListQuerySchema, openingStockSchema, serialListQuerySchema, updateLocationSchema } from "../validators/inventory.validator.js";

function failValidation(res: Response, issues: unknown) { return res.status(400).json({ success: false, message: "Validation failed.", errors: issues }); }
function handleError(res: Response, error: unknown) {
  if (error instanceof service.InventoryServiceError || error instanceof locations.LocationError) return res.status(error.statusCode).json({ success: false, message: error.message });
  console.error("Inventory controller error:", error);
  return res.status(500).json({ success: false, message: "Internal server error." });
}
function page(res: Response, result: { data: unknown[]; total: number }, query: { page: number; limit: number }) {
  return res.status(200).json({ success: true, data: result.data, pagination: { page: query.page, limit: query.limit, total: result.total, totalPages: Math.ceil(result.total / query.limit) } });
}

export async function createLocationController(req: Request, res: Response) {
  const parsed = createLocationSchema.safeParse(req.body); if (!parsed.success) return failValidation(res, parsed.error.issues);
  if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." });
  try { return res.status(201).json({ success: true, data: await locations.create(parsed.data, req.authUser.id) }); } catch (error) { return handleError(res, error); }
}
export async function listLocationsController(req: Request, res: Response) {
  const parsed = locationListQuerySchema.safeParse(req.query); if (!parsed.success) return failValidation(res, parsed.error.issues);
  try { return page(res, await service.listLocations(parsed.data.search, parsed.data.status, parsed.data.page, parsed.data.limit), parsed.data); } catch (error) { return handleError(res, error); }
}
export async function getLocationController(req: Request, res: Response) {
  const parsed = locationIdSchema.safeParse(req.params); if (!parsed.success) return failValidation(res, parsed.error.issues);
  try { const data = await service.getLocation(parsed.data.id); return data ? res.status(200).json({ success: true, data }) : res.status(404).json({ success: false, message: "Inventory location not found." }); } catch (error) { return handleError(res, error); }
}
export async function updateLocationController(req: Request, res: Response) {
  const id = locationIdSchema.safeParse(req.params); const body = updateLocationSchema.safeParse(req.body); if (!id.success || !body.success) return failValidation(res, [...(id.success ? [] : id.error.issues), ...(body.success ? [] : body.error.issues)]);
  if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." });
  try { const data = await locations.update(id.data.id, body.data, req.authUser.id); return data ? res.status(200).json({ success: true, data }) : res.status(404).json({ success: false, message: "Inventory location not found." }); } catch (error) { return handleError(res, error); }
}
async function locationStatus(req: Request, res: Response, action: "activate"|"deactivate"|"archive"|"restore") { const parsed = locationIdSchema.safeParse(req.params); if (!parsed.success) return failValidation(res, parsed.error.issues); if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." }); try { const data = await locations.change(parsed.data.id, action, req.authUser.id); return data ? res.status(200).json({ success: true, data }) : res.status(404).json({ success: false, message: "Inventory location not found." }); } catch (error) { return handleError(res, error); } }
export const activateLocationController = (req: Request, res: Response) => locationStatus(req, res, "activate");
export const deactivateLocationController = (req: Request, res: Response) => locationStatus(req, res, "deactivate");
export const archiveLocationController = (req: Request, res: Response) => locationStatus(req, res, "archive");
export const restoreLocationController = (req: Request, res: Response) => locationStatus(req, res, "restore");
export async function listArchivedLocationsController(_req: Request, res: Response) { try { return res.status(200).json({success:true,data:await locations.listArchived()}); } catch(error) { return handleError(res,error); } }
export async function listBalancesController(req: Request, res: Response) { const parsed = balanceListQuerySchema.safeParse(req.query); if (!parsed.success) return failValidation(res, parsed.error.issues); try { return page(res, await service.listBalances(parsed.data), parsed.data); } catch (error) { return handleError(res, error); } }
export async function listMovementsController(req: Request, res: Response) { const parsed = movementListQuerySchema.safeParse(req.query); if (!parsed.success) return failValidation(res, parsed.error.issues); try { return page(res, await service.listMovements(parsed.data), parsed.data); } catch (error) { return handleError(res, error); } }
export async function listBatchesController(req: Request, res: Response) { const parsed = batchListQuerySchema.safeParse(req.query); if (!parsed.success) return failValidation(res, parsed.error.issues); try { return page(res, await service.listBatches(parsed.data), parsed.data); } catch (error) { return handleError(res, error); } }
export async function listSerialsController(req: Request, res: Response) { const parsed = serialListQuerySchema.safeParse(req.query); if (!parsed.success) return failValidation(res, parsed.error.issues); try { return page(res, await service.listSerials(parsed.data), parsed.data); } catch (error) { return handleError(res, error); } }
export async function listLowStockController(req: Request, res: Response) { const parsed = expiryAlertQuerySchema.pick({ location_id: true, page: true, limit: true }).safeParse(req.query); if (!parsed.success) return failValidation(res, parsed.error.issues); try { return page(res, await service.listLowStock(parsed.data), parsed.data); } catch (error) { return handleError(res, error); } }
export async function listExpiryAlertsController(req: Request, res: Response) { const parsed = expiryAlertQuerySchema.safeParse(req.query); if (!parsed.success) return failValidation(res, parsed.error.issues); try { return page(res, await service.listExpiryAlerts(parsed.data), parsed.data); } catch (error) { return handleError(res, error); } }
export async function openingStockController(req: Request, res: Response) { const parsed = openingStockSchema.safeParse(req.body); if (!parsed.success) return failValidation(res, parsed.error.issues); if (!req.authUser) return res.status(401).json({ success: false, message: "Authentication required." }); try { const data = await service.recordOpeningStock(parsed.data, req.authUser.id); return res.status(data.replayed ? 200 : 201).json({ success: true, data }); } catch (error) { return handleError(res, error); } }
