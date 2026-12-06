import type { Request,Response } from "express";
import * as service from "../services/inventory-reorder.service.js";
import { reorderListSchema,reorderParamsSchema,upsertReorderSchema } from "../validators/inventory-reorder.validator.js";

function error(res:Response,e:unknown) {
  if (e instanceof service.ReorderError) return res.status(e.statusCode).json({success:false,message:e.message});
  console.error("Inventory reorder error:",e);
  return res.status(500).json({success:false,message:"Internal server error."});
}
export async function listReorderLevels(req:Request,res:Response) {
  const parsed=reorderListSchema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({success:false,message:"Invalid query parameters.",errors:parsed.error.issues});
  try { const result=await service.list(parsed.data); return res.json({success:true,data:result.data,pagination:{page:parsed.data.page,limit:parsed.data.limit,total:result.total,totalPages:Math.ceil(result.total/parsed.data.limit)}}); } catch(e) { return error(res,e); }
}
export async function putReorderLevel(req:Request,res:Response) {
  const params=reorderParamsSchema.safeParse(req.params); const body=upsertReorderSchema.safeParse(req.body);
  if (!params.success || !body.success) return res.status(400).json({success:false,message:"Validation failed.",errors:[...(params.success?[]:params.error.issues),...(body.success?[]:body.error.issues)]});
  if (!req.authUser) return res.status(401).json({success:false,message:"Authentication required."});
  try { return res.json({success:true,data:await service.upsert(params.data.productVariantId,params.data.locationId,body.data,req.authUser.id)}); } catch(e) { return error(res,e); }
}
export async function deleteReorderLevel(req:Request,res:Response) {
  const params=reorderParamsSchema.safeParse(req.params);
  if (!params.success) return res.status(400).json({success:false,message:"Invalid identifiers.",errors:params.error.issues});
  if (!req.authUser) return res.status(401).json({success:false,message:"Authentication required."});
  try { const removed=await service.remove(params.data.productVariantId,params.data.locationId,req.authUser.id); return removed ? res.json({success:true,message:"Reorder level removed."}) : res.status(404).json({success:false,message:"Reorder level not found."}); } catch(e) { return error(res,e); }
}
