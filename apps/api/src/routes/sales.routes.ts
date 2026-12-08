import {Router} from "express";
import {z} from "zod";
import {pool} from "../config/database.js";
import {authenticate} from "../middleware/auth.middleware.js";
import {requirePermission} from "../middleware/require-permission.js";
import {checkoutSchema,customerSchema,duePaymentSchema,posSettingsSchema,returnSchema} from "../validators/sales.validator.js";
import {checkoutSale,CheckoutError} from "../services/sales-checkout.service.js";
import {postSaleReturn,ReturnError} from "../services/sales-return.service.js";
import {collectDue,DuePaymentError} from "../services/sales-due.service.js";
import {withTransaction} from "../utils/with-transaction.js";
import {createAuditLog} from "../services/audit-log.service.js";
import {checkPermission} from "../services/rbac.service.js";

const router=Router();
router.use(authenticate);
router.get("/customers",requirePermission("sales.view"),async (req,res)=>{
  const q=z.object({search:z.string().trim().max(100).default("")}).safeParse(req.query);if(!q.success)return res.status(400).json({success:false,message:"Invalid customer search."});
  try{const rows=await pool.query("SELECT id,full_name,phone,address FROM customers WHERE is_active AND (full_name ILIKE '%'||$1||'%' OR phone ILIKE '%'||$1||'%') ORDER BY full_name,id LIMIT 100",[q.data.search]);return res.json({success:true,data:rows.rows});}catch(error){console.error("Customer search error",error);return res.status(500).json({success:false,message:"Unable to load customers."});}
});
router.post("/customers",requirePermission("sales.customer.manage"),async (req,res)=>{
  const input=customerSchema.safeParse(req.body);if(!input.success||!req.authUser)return res.status(400).json({success:false,message:"Enter a valid customer name and details."});
  try{const user=req.authUser.id;const row=await withTransaction(async c=>{const r=await c.query("INSERT INTO customers(full_name,phone,address,created_by) VALUES($1,$2,$3,$4) RETURNING id,full_name,phone,address",[input.data.full_name,input.data.phone||null,input.data.address||null,user]);await createAuditLog(c,{tableName:"customers",recordId:r.rows[0].id,action:"CREATE",performedBy:user,newValues:r.rows[0]});return r.rows[0];});return res.status(201).json({success:true,data:row});}catch(error){console.error("Customer creation error",error);return res.status(500).json({success:false,message:"Unable to create customer."});}
});
router.get("/locations",requirePermission("sales.view"),async (_req,res)=>{
  try {
    const result=await pool.query("SELECT id,name,code FROM inventory_locations WHERE is_active AND deleted_at IS NULL ORDER BY name,id");
    return res.json({success:true,data:result.rows});
  } catch(error){console.error("POS locations error",error);return res.status(500).json({success:false,message:"Unable to load selling locations."});}
});
router.get("/settings",requirePermission("sales.view"),async (_req,res)=>{
  try {
    const result=await pool.query(`SELECT s.selling_location_id,l.name AS selling_location_name,l.is_active,l.deleted_at
      FROM pos_settings s LEFT JOIN inventory_locations l ON l.id=s.selling_location_id WHERE s.singleton`);
    return res.json({success:true,data:result.rows[0]??null});
  } catch(error){console.error("POS settings error",error);return res.status(500).json({success:false,message:"Unable to load POS settings."});}
});
router.put("/settings",requirePermission("sales.settings.manage"),async (req,res)=>{
  const parsed=posSettingsSchema.safeParse(req.body);
  if(!parsed.success||!req.authUser)return res.status(400).json({success:false,message:"Select a valid selling location."});
  try {
    const user=req.authUser.id;
    const saved=await withTransaction(async client=>{
      const location=await client.query("SELECT id,name FROM inventory_locations WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE",[parsed.data.selling_location_id]);
      if(!location.rowCount)return null;
      const previous=await client.query("SELECT selling_location_id FROM pos_settings WHERE singleton FOR UPDATE");
      await client.query("UPDATE pos_settings SET selling_location_id=$1,updated_by=$2,updated_at=NOW() WHERE singleton",[parsed.data.selling_location_id,user]);
      await createAuditLog(client,{tableName:"pos_settings",recordId:parsed.data.selling_location_id,action:"UPDATE",performedBy:user,oldValues:previous.rows[0]??null,newValues:parsed.data});
      return location.rows[0];
    });
    return saved?res.json({success:true,data:saved}):res.status(400).json({success:false,message:"The selling location must be active."});
  } catch(error){console.error("POS settings update error",error);return res.status(500).json({success:false,message:"Unable to save POS settings."});}
});

router.get("/products",requirePermission("sales.view"),async (req,res)=>{
  const parsed=z.object({search:z.string().trim().min(1).max(120),location_id:z.string().uuid().optional()}).safeParse(req.query);
  if(!parsed.success)return res.status(400).json({success:false,message:"Enter a product name, SKU, or barcode."});
  try {
    const location=await pool.query(`SELECT l.id FROM pos_settings s JOIN inventory_locations l ON l.id=COALESCE($1::uuid,s.selling_location_id) WHERE s.singleton AND l.is_active AND l.deleted_at IS NULL`,[parsed.data.location_id??null]);
    if(!location.rowCount)return res.status(400).json({success:false,message:"Choose an active selling location."});
    const data=await pool.query(`SELECT v.id AS product_variant_id,p.name AS product_name,v.variant_name,v.sku_code,v.tracking_policy,v.base_unit_id,
      price.price_per_base_unit::text AS selling_price_per_base_unit,
      COALESCE((SELECT SUM(b.available_quantity) FROM inventory_balances b LEFT JOIN inventory_batches ib ON ib.id=b.batch_id WHERE b.product_variant_id=v.id AND b.location_id=$2 AND (ib.expiry_date IS NULL OR ib.expiry_date >= (NOW() AT TIME ZONE 'Asia/Dhaka')::date)),0)::text AS available_quantity,
      COALESCE((SELECT json_agg(json_build_object('unit_id',u.id,'name',u.name,'conversion_factor',vu.conversion_factor::text,'allows_fraction',u.allows_fraction,'selling_price',round(price.price_per_base_unit*vu.conversion_factor,4)::text) ORDER BY u.name) FROM product_variant_units vu JOIN units u ON u.id=vu.unit_id WHERE vu.product_variant_id=v.id AND vu.is_sale_unit AND u.is_active AND u.deleted_at IS NULL),'[]'::json) AS units
      FROM product_variants v JOIN products p ON p.id=v.product_id CROSS JOIN pos_settings s
      LEFT JOIN product_variant_selling_prices price ON price.product_variant_id=v.id AND price.base_unit_id=v.base_unit_id
      WHERE s.singleton AND v.is_active AND v.deleted_at IS NULL AND p.is_active AND p.deleted_at IS NULL
      AND (p.name ILIKE '%'||$1||'%' OR v.variant_name ILIKE '%'||$1||'%' OR v.sku_code ILIKE '%'||$1||'%' OR EXISTS(SELECT 1 FROM product_barcodes b WHERE b.product_variant_id=v.id AND b.deleted_at IS NULL AND b.barcode_value ILIKE '%'||$1||'%') OR EXISTS(SELECT 1 FROM brands br WHERE br.id=p.brand_id AND br.name ILIKE '%'||$1||'%') OR EXISTS(SELECT 1 FROM medicines m JOIN generic_names g ON g.id=m.generic_name_id WHERE m.product_variant_id=v.id AND g.name ILIKE '%'||$1||'%'))
      ORDER BY CASE WHEN v.sku_code=$1 THEN 0 ELSE 1 END,p.name,v.variant_name LIMIT 100`,[parsed.data.search,location.rows[0].id]);
    return res.json({success:true,data:data.rows});
  } catch(error){console.error("POS product search error",error);return res.status(500).json({success:false,message:"Unable to search products."});}
});
router.get("/serials",requirePermission("sales.view"),async (req,res)=>{
  const q=z.object({product_variant_id:z.string().uuid(),location_id:z.string().uuid()}).safeParse(req.query);
  if(!q.success)return res.status(400).json({success:false,message:"Choose a valid product and location."});
  try {const rows=await pool.query("SELECT id,serial_number FROM inventory_serials WHERE product_variant_id=$1 AND current_location_id=$2 AND serial_status='AVAILABLE' ORDER BY serial_number LIMIT 100",[q.data.product_variant_id,q.data.location_id]);return res.json({success:true,data:rows.rows});}
  catch(error){console.error("POS serial lookup error",error);return res.status(500).json({success:false,message:"Unable to load serial numbers."});}
});
router.post("/checkout",requirePermission("sales.checkout"),async (req,res)=>{
  const parsed=checkoutSchema.safeParse(req.body);if(!parsed.success||!req.authUser){
    const issue=parsed.success?undefined:parsed.error.issues[0];
    const path=issue?.path??[];const index=typeof path[1]==="number"?path[1]+1:null;
    const field=path[0]==="items"?`Product ${index??""} ${path[2]==="quantity"?"quantity":path[2]==="expected_unit_price"?"selling price":"details"}`:path[0]==="payments"?`Payment ${index??""} ${path[2]==="amount"?"amount":"details"}`:path[0]==="discount_amount"?"Discount": "Cart or payment details";
    return res.status(400).json({success:false,message:issue?`${field}: ${issue.message}`:"Check the cart and payment details.",errors:parsed.success?[]:parsed.error.issues});
  }
  try {if(parsed.data.discount_amount&&/[1-9]/.test(parsed.data.discount_amount)&&!(await checkPermission(req.authUser.id,"sales.discount")).allowed)return res.status(403).json({success:false,message:"You do not have permission to apply discounts."});if(parsed.data.allow_due&&!(await checkPermission(req.authUser.id,"sales.due.create")).allowed)return res.status(403).json({success:false,message:"You do not have permission to sell on due."});const result=await checkoutSale(parsed.data,req.authUser.id);return res.status(result.replayed?200:201).json({success:true,data:result});}
  catch(error){if(error instanceof CheckoutError)return res.status(409).json({success:false,message:error.message});console.error("POS checkout error",error);return res.status(500).json({success:false,message:"Unable to complete the sale."});}
});
router.get("/reports/summary",requirePermission("sales.view"),async (req,res)=>{
  const q=z.object({from:z.iso.date(),to:z.iso.date()}).safeParse(req.query);
  if(!q.success||q.data.from>q.data.to)return res.status(400).json({success:false,message:"Choose a valid date range."});
  try{
    const totals=await pool.query(`SELECT count(*)::int AS sale_count,COALESCE(sum(grand_total),0)::text AS gross_sales,COALESCE(sum(change_amount),0)::text AS change_given FROM sales WHERE status='POSTED' AND (sale_date AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date`,[q.data.from,q.data.to]);
    const methods=await pool.query(`SELECT p.payment_method,sum(p.amount)::text AS received FROM sale_payments p JOIN sales s ON s.id=p.sale_id WHERE s.status='POSTED' AND (s.sale_date AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date GROUP BY p.payment_method ORDER BY p.payment_method`,[q.data.from,q.data.to]);
    const returns=await pool.query(`SELECT count(*)::int AS return_count,COALESCE(sum(refund_amount),0)::text AS refunds FROM pos_sale_returns WHERE (created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date`,[q.data.from,q.data.to]);
    const collections=await pool.query(`SELECT payment_method,sum(amount)::text AS received FROM sale_due_payments WHERE (received_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date GROUP BY payment_method ORDER BY payment_method`,[q.data.from,q.data.to]);
    return res.json({success:true,data:{...totals.rows[0],...returns.rows[0],payments:methods.rows,due_collections:collections.rows,from:q.data.from,to:q.data.to}});
  }catch(error){console.error("Sales summary error",error);return res.status(500).json({success:false,message:"Unable to load sales summary."});}
});
router.get("/dues",requirePermission("sales.view"),async (req,res)=>{
  try {const rows=await pool.query(`SELECT s.id,s.invoice_number,s.sale_date,c.full_name AS customer_name,c.phone,GREATEST(s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(amount) FROM sale_due_payments WHERE sale_id=s.id),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0),0)::text AS due FROM sales s JOIN customers c ON c.id=s.customer_id WHERE s.status='POSTED' AND s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(amount) FROM sale_due_payments WHERE sale_id=s.id),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0)>0 ORDER BY s.sale_date,s.id LIMIT 100`);return res.json({success:true,data:rows.rows});}
  catch(error){console.error("Due invoices error",error);return res.status(500).json({success:false,message:"Unable to load due invoices."});}
});
router.get("/",requirePermission("sales.view"),async (req,res)=>{
  const parsed=z.object({page:z.coerce.number().int().min(1).default(1),search:z.string().trim().max(100).default("")}).safeParse(req.query);
  if(!parsed.success)return res.status(400).json({success:false,message:"Invalid sales search."});
  try {
    const {page,search}=parsed.data;
    const data=await pool.query(`SELECT s.id,s.invoice_number,s.status,s.sale_date,s.grand_total::text,s.amount_paid::text,c.full_name AS customer_name FROM sales s LEFT JOIN customers c ON c.id=s.customer_id WHERE s.invoice_number ILIKE '%'||$1||'%' OR c.full_name ILIKE '%'||$1||'%' ORDER BY s.sale_date DESC,s.id DESC LIMIT 26 OFFSET $2`,[search,(page-1)*25]);
    return res.json({success:true,data:data.rows.slice(0,25),pagination:{page,hasNextPage:data.rows.length>25}});
  }catch(error){console.error("Sales list error",error);return res.status(500).json({success:false,message:"Unable to load sales."});}
});
router.post("/:id/returns",requirePermission("sales.return"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id),input=returnSchema.safeParse(req.body);
  if(!id.success||!input.success||!req.authUser)return res.status(400).json({success:false,message:"Check the returned quantities and reason."});
  try {const result=await postSaleReturn(id.data,input.data,req.authUser.id);return res.status(result.replayed?200:201).json({success:true,data:result});}
  catch(error){if(error instanceof ReturnError)return res.status(409).json({success:false,message:error.message});console.error("Sale return error",error);return res.status(500).json({success:false,message:"Unable to post the return."});}
});
router.post("/:id/due-payments",requirePermission("sales.due.collect"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id),input=duePaymentSchema.safeParse(req.body);
  if(!id.success||!input.success||!req.authUser)return res.status(400).json({success:false,message:"Enter valid payment details."});
  try{const result=await collectDue(id.data,input.data,req.authUser.id);return res.status(result.replayed?200:201).json({success:true,data:result});}
  catch(error){if(error instanceof DuePaymentError)return res.status(409).json({success:false,message:error.message});console.error("Due collection error",error);return res.status(500).json({success:false,message:"Unable to record the due payment."});}
});
router.get("/:id",requirePermission("sales.view"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id);if(!id.success)return res.status(400).json({success:false,message:"Invalid sale."});
  try {
    const result=await pool.query(`SELECT s.*,l.name AS location_name,c.full_name AS customer_name,GREATEST(s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(amount) FROM sale_due_payments WHERE sale_id=s.id),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0),0)::text AS due_amount FROM sales s JOIN inventory_locations l ON l.id=s.location_id LEFT JOIN customers c ON c.id=s.customer_id WHERE s.id=$1`,[id.data]);
    if(!result.rowCount)return res.status(404).json({success:false,message:"Sale not found."});
    const items=await pool.query(`SELECT si.*,COALESCE(si.product_name_snapshot,p.name) AS product_name,COALESCE(si.variant_name_snapshot,v.variant_name) AS variant_name,COALESCE(si.unit_name_snapshot,u.name) AS unit_name,bu.name AS base_unit_name,COALESCE((SELECT json_agg(json_build_object('id',a.id,'batch_number',b.batch_number,'expiry_date',b.expiry_date,'base_quantity',a.base_quantity::text,'remaining_quantity',(a.base_quantity-COALESCE((SELECT sum(ra.base_quantity) FROM pos_sale_return_allocations ra WHERE ra.sale_allocation_id=a.id),0))::text)) FROM sale_item_allocations a LEFT JOIN inventory_batches b ON b.id=a.batch_id WHERE a.sale_item_id=si.id),'[]'::json) AS allocations FROM sale_items si JOIN product_variants v ON v.id=si.product_variant_id JOIN products p ON p.id=v.product_id JOIN units u ON u.id=si.unit_id LEFT JOIN units bu ON bu.id=v.base_unit_id WHERE si.sale_id=$1 ORDER BY si.line_number`,[id.data]);
    const payments=await pool.query("SELECT payment_method,amount,payment_reference FROM sale_payments WHERE sale_id=$1 ORDER BY created_at,id",[id.data]);
    const returns=await pool.query("SELECT id,return_number,settlement_method,refund_amount,due_reduction,reason,created_at FROM pos_sale_returns WHERE sale_id=$1 ORDER BY created_at DESC",[id.data]);
    const duePayments=await pool.query("SELECT payment_method,amount,payment_reference,received_at FROM sale_due_payments WHERE sale_id=$1 ORDER BY received_at,id",[id.data]);
    return res.json({success:true,data:{...result.rows[0],items:items.rows,payments:payments.rows,returns:returns.rows,due_payments:duePayments.rows}});
  }catch(error){console.error("Sale detail error",error);return res.status(500).json({success:false,message:"Unable to load sale details."});}
});
export default router;
