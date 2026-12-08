import type {Request,Response} from "express";import * as service from "../services/purchase.service.js";import {supplierSchema,purchaseSchema,purchaseIdSchema,purchaseItemIdSchema,purchaseSellingPriceSchema,paymentSchema,listQuerySchema} from "../validators/purchase.validator.js";
function error(res:Response,e:unknown){if(e instanceof service.PurchaseError)return res.status(e.statusCode).json({success:false,message:e.message});console.error("Purchase error",e);return res.status(500).json({success:false,message:"Internal server error."});}
function id(req:Request,res:Response){const p=purchaseIdSchema.safeParse(req.params);if(!p.success){res.status(400).json({success:false,message:"Invalid ID."});return null;}return p.data.id;}
function page(res:Response,r:{data:unknown[];total:number},p:{page:number;limit:number}){return res.json({success:true,data:r.data,pagination:{page:p.page,limit:p.limit,total:r.total,totalPages:Math.ceil(r.total/p.limit)}});}
export async function listSuppliers(req:Request,res:Response){const p=listQuerySchema.safeParse(req.query);if(!p.success)return res.status(400).json({success:false,message:"Invalid query."});try{return page(res,await service.listSuppliers(p.data.search,p.data.page,p.data.limit),p.data);}catch(e){return error(res,e);}}
async function saveSupplier(req:Request,res:Response,update:boolean){const key=update?id(req,res):null;if(update&&!key)return;const p=supplierSchema.safeParse(req.body);if(!p.success)return res.status(400).json({success:false,message:"Validation failed.",errors:p.error.issues});if(!req.authUser)return res.status(401).json({success:false,message:"Authentication required."});try{return res.status(update?200:201).json({success:true,data:await service.saveSupplier(key,p.data,req.authUser.id)});}catch(e){return error(res,e);}}
export const createSupplier=(req:Request,res:Response)=>saveSupplier(req,res,false);export const updateSupplier=(req:Request,res:Response)=>saveSupplier(req,res,true);
export async function create(req:Request,res:Response){const p=purchaseSchema.safeParse(req.body);if(!p.success)return res.status(400).json({success:false,message:"Validation failed.",errors:p.error.issues});if(!req.authUser)return res.status(401).json({success:false,message:"Authentication required."});try{return res.status(201).json({success:true,data:await service.create(p.data,req.authUser.id)});}catch(e){return error(res,e);}}
export async function list(req:Request,res:Response){const p=listQuerySchema.safeParse(req.query);if(!p.success)return res.status(400).json({success:false,message:"Invalid query."});try{return page(res,await service.list(p.data.search,p.data.page,p.data.limit),p.data);}catch(e){return error(res,e);}}
export async function get(req:Request,res:Response){const key=id(req,res);if(!key)return;try{const data=await service.get(key);return data?res.json({success:true,data}):res.status(404).json({success:false,message:"Purchase not found."});}catch(e){return error(res,e);}}
async function action(req:Request,res:Response,name:"receive"|"cancel"){const key=id(req,res);if(!key)return;if(!req.authUser)return res.status(401).json({success:false,message:"Authentication required."});try{return res.json({success:true,data:await service[name](key,req.authUser.id)});}catch(e){return error(res,e);}}
export const receive=(req:Request,res:Response)=>action(req,res,"receive");export const cancel=(req:Request,res:Response)=>action(req,res,"cancel");
export async function updateItemSellingPrice(req:Request,res:Response){const params=purchaseItemIdSchema.safeParse(req.params);const body=purchaseSellingPriceSchema.safeParse(req.body);if(!params.success||!body.success)return res.status(400).json({success:false,message:"Enter a valid selling price greater than zero."});if(!req.authUser)return res.status(401).json({success:false,message:"Authentication required."});try{return res.json({success:true,data:await service.updateDraftSellingPrice(params.data.id,params.data.itemId,body.data.selling_price,req.authUser.id)});}catch(e){return error(res,e);}}
export async function payment(req:Request,res:Response){const key=id(req,res);if(!key)return;const p=paymentSchema.safeParse(req.body);if(!p.success)return res.status(400).json({success:false,message:"Validation failed.",errors:p.error.issues});if(!req.authUser)return res.status(401).json({success:false,message:"Authentication required."});try{const data=await service.addPayment(key,p.data,req.authUser.id);return res.status(data.replayed?200:201).json({success:true,data});}catch(e){return error(res,e);}}

export async function listArchivedSuppliers(req:Request,res:Response){
  const p=listQuerySchema.safeParse(req.query);
  if(!p.success)return res.status(400).json({success:false,message:"Invalid query."});
  try{return page(res,await service.listArchivedSuppliers(p.data.search,p.data.page,p.data.limit),p.data);}catch(e){return error(res,e);}
}
export async function getSupplier(req:Request,res:Response){
  const key=id(req,res);if(!key)return;
  try{return res.json({success:true,data:await service.getSupplier(key)});}catch(e){return error(res,e);}
}
export async function getSupplierSummary(req:Request,res:Response){
  const key=id(req,res);if(!key)return;
  try{return res.json({success:true,data:await service.getSupplierSummary(key)});}catch(e){return error(res,e);}
}
export function supplierAction(action:"activate"|"deactivate"|"archive"|"restore"){
  return async (req:Request,res:Response)=>{
    const key=id(req,res);if(!key)return;
    if(!req.authUser)return res.status(401).json({success:false,message:"Authentication required."});
    try{return res.json({success:true,data:await service.changeSupplierStatus(key,action,req.authUser.id)});}catch(e){return error(res,e);}
  };
}
export function supplierHistory(kind:"purchases"|"payments"){
  return async (req:Request,res:Response)=>{
    const key=id(req,res);if(!key)return;
    const p=listQuerySchema.safeParse(req.query);
    if(!p.success)return res.status(400).json({success:false,message:"Invalid query."});
    try{return page(res,await service.listSupplierHistory(key,kind,p.data.search,p.data.page,p.data.limit),p.data);}catch(e){return error(res,e);}
  };
}
