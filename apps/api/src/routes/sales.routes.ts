import {Router} from "express";
import {z} from "zod";
import {pool} from "../config/database.js";
import {authenticate} from "../middleware/auth.middleware.js";
import {requirePermission} from "../middleware/require-permission.js";
import {checkoutSchema,customerSchema,duePaymentSchema,duePaymentReversalSchema,posSettingsSchema,returnSchema} from "../validators/sales.validator.js";
import {checkoutSale,CheckoutError} from "../services/sales-checkout.service.js";
import {postSaleReturn,ReturnError} from "../services/sales-return.service.js";
import {collectDue,reverseDuePayment,DuePaymentError} from "../services/sales-due.service.js";
import {withTransaction} from "../utils/with-transaction.js";
import {createAuditLog} from "../services/audit-log.service.js";
import {checkPermission} from "../services/rbac.service.js";

const router=Router();
router.use(authenticate);
router.get("/shop",requirePermission("sales.view"),async (_req,res)=>{
  try{const result=await pool.query("SELECT pharmacy_name,business_phone,address_line_1 FROM pharmacies ORDER BY created_at LIMIT 1");return res.json({success:true,data:result.rows[0]??null});}
  catch(error){console.error("POS shop details error",error);return res.status(500).json({success:false,message:"Unable to load pharmacy details."});}
});
router.get("/customers",requirePermission("sales.view"),async (req,res)=>{
  const q=z.object({search:z.string().trim().max(100).default(""),status:z.enum(["active","archived"]).default("active")}).safeParse(req.query);if(!q.success)return res.status(400).json({success:false,message:"Invalid customer search."});
  try{const rows=await pool.query("SELECT c.id,c.full_name,c.phone,c.address,c.is_active,b.available_credit::text AS available_credit FROM customers c JOIN customer_credit_balances b ON b.customer_id=c.id WHERE c.is_active=$2 AND (c.full_name ILIKE '%'||$1||'%' OR c.phone ILIKE '%'||$1||'%') ORDER BY c.full_name,c.id LIMIT 100",[q.data.search,q.data.status==="active"]);return res.json({success:true,data:rows.rows});}catch(error){console.error("Customer search error",error);return res.status(500).json({success:false,message:"Unable to load customers."});}
});
router.post("/customers",requirePermission("sales.customer.manage"),async (req,res)=>{
  const input=customerSchema.safeParse(req.body);if(!input.success||!req.authUser)return res.status(400).json({success:false,message:"Enter a valid customer name and details."});
  try{const user=req.authUser.id;const row=await withTransaction(async c=>{const r=await c.query("INSERT INTO customers(full_name,phone,address,created_by) VALUES($1,$2,$3,$4) RETURNING id,full_name,phone,address",[input.data.full_name,input.data.phone||null,input.data.address||null,user]);await createAuditLog(c,{tableName:"customers",recordId:r.rows[0].id,action:"CREATE",performedBy:user,newValues:r.rows[0]});return r.rows[0];});return res.status(201).json({success:true,data:row});}catch(error){console.error("Customer creation error",error);return res.status(500).json({success:false,message:"Unable to create customer."});}
});
router.patch("/customers/:id",requirePermission("sales.customer.manage"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id),input=customerSchema.safeParse(req.body);
  if(!id.success||!input.success||!req.authUser)return res.status(400).json({success:false,message:"Enter valid customer details."});
  try{const user=req.authUser.id;const row=await withTransaction(async c=>{const old=await c.query("SELECT id,full_name,phone,address FROM customers WHERE id=$1 AND is_active FOR UPDATE",[id.data]);if(!old.rowCount)return null;const result=await c.query("UPDATE customers SET full_name=$2,phone=$3,address=$4 WHERE id=$1 RETURNING id,full_name,phone,address",[id.data,input.data.full_name,input.data.phone||null,input.data.address||null]);await createAuditLog(c,{tableName:"customers",recordId:id.data,action:"UPDATE",performedBy:user,oldValues:old.rows[0],newValues:result.rows[0]});return result.rows[0];});return row?res.json({success:true,data:row}):res.status(404).json({success:false,message:"Customer not found."});}catch(error){console.error("Customer update error",error);return res.status(500).json({success:false,message:"Unable to update customer."});}
});
router.patch("/customers/:id/status",requirePermission("sales.customer.archive"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id),input=z.object({active:z.boolean()}).strict().safeParse(req.body);
  if(!id.success||!input.success||!req.authUser)return res.status(400).json({success:false,message:"Invalid customer status."});
  try{const user=req.authUser.id;const result=await withTransaction(async c=>{
    const old=await c.query("SELECT id,is_active FROM customers WHERE id=$1 FOR UPDATE",[id.data]);if(!old.rowCount)return "missing";
    if(!input.data.active){const checks=await c.query<{blocked:boolean}>(`SELECT (b.available_credit<>0 OR EXISTS(SELECT 1 FROM sales s WHERE s.customer_id=$1 AND s.status='POSTED' AND s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(dp.amount) FROM sale_due_payments dp WHERE dp.sale_id=s.id AND NOT EXISTS(SELECT 1 FROM sale_due_payment_reversals dr WHERE dr.payment_id=dp.id)),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0)>0)) AS blocked FROM customer_credit_balances b WHERE b.customer_id=$1`,[id.data]);if(checks.rows[0]?.blocked)return "balance";}
    await c.query("UPDATE customers SET is_active=$2 WHERE id=$1",[id.data,input.data.active]);await createAuditLog(c,{tableName:"customers",recordId:id.data,action:"UPDATE",performedBy:user,oldValues:old.rows[0],newValues:{is_active:input.data.active}});return "ok";
  });if(result==="missing")return res.status(404).json({success:false,message:"Customer not found."});if(result==="balance")return res.status(409).json({success:false,message:"Settle the customer's due and store-credit balance before archiving."});return res.json({success:true});}catch(error){console.error("Customer status error",error);return res.status(500).json({success:false,message:"Unable to update customer status."});}
});
router.get("/customers/:id/credit",requirePermission("sales.view"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id);if(!id.success)return res.status(400).json({success:false,message:"Invalid customer."});
  try{
    const balance=await pool.query("SELECT c.id,c.full_name,b.available_credit::text AS available_credit FROM customers c JOIN customer_credit_balances b ON b.customer_id=c.id WHERE c.id=$1",[id.data]);
    if(!balance.rowCount)return res.status(404).json({success:false,message:"Customer not found."});
    const history=await pool.query(`SELECT CASE WHEN e.amount_delta<0 THEN 'ADJUSTMENT' ELSE 'CREDIT' END AS kind,e.amount_delta::text AS amount,e.created_at,r.return_number,NULL::text AS invoice_number FROM customer_credit_entries e LEFT JOIN pos_sale_returns r ON r.id=e.pos_return_id WHERE e.customer_id=$1 UNION ALL SELECT 'USED' AS kind,(-a.amount)::text AS amount,a.created_at,NULL::text AS return_number,s.invoice_number FROM customer_credit_applications a JOIN sales s ON s.id=a.sale_id WHERE a.customer_id=$1 ORDER BY created_at DESC LIMIT 100`,[id.data]);
    return res.json({success:true,data:{...balance.rows[0],history:history.rows}});
  }catch(error){console.error("Customer credit history error",error);return res.status(500).json({success:false,message:"Unable to load store-credit history."});}
});
router.get("/locations",requirePermission("sales.view"),async (_req,res)=>{
  try {
    const result=await pool.query("SELECT id,name,code FROM inventory_locations WHERE is_active AND deleted_at IS NULL ORDER BY name,id");
    return res.json({success:true,data:result.rows});
  } catch(error){console.error("POS locations error",error);return res.status(500).json({success:false,message:"Unable to load selling locations."});}
});
router.get("/settings",requirePermission("sales.view"),async (_req,res)=>{
  try {
    const result=await pool.query(`SELECT s.selling_location_id,s.return_window_days,l.name AS selling_location_name,l.is_active,l.deleted_at
      FROM pos_settings s LEFT JOIN inventory_locations l ON l.id=s.selling_location_id WHERE s.singleton`);
    return res.json({success:true,data:result.rows[0]??null});
  } catch(error){console.error("POS settings error",error);return res.status(500).json({success:false,message:"Unable to load POS settings."});}
});
router.patch("/settings/return-policy",requirePermission("sales.return_policy.manage"),async (req,res)=>{
  const input=z.object({return_window_days:z.number().int().min(0).max(3650)}).strict().safeParse(req.body);
  if(!input.success||!req.authUser)return res.status(400).json({success:false,message:"Enter a return window between 0 and 3650 days."});
  try{const user=req.authUser.id;const row=await withTransaction(async c=>{const previous=await c.query("SELECT selling_location_id,return_window_days FROM pos_settings WHERE singleton FOR UPDATE");const updated=await c.query("UPDATE pos_settings SET return_window_days=$1,updated_by=$2,updated_at=NOW() WHERE singleton RETURNING return_window_days",[input.data.return_window_days,user]);await createAuditLog(c,{tableName:"pos_settings",recordId:previous.rows[0].selling_location_id,action:"UPDATE",performedBy:user,oldValues:previous.rows[0],newValues:updated.rows[0]});return updated.rows[0];});return res.json({success:true,data:row});}catch(error){console.error("Return policy update error",error);return res.status(500).json({success:false,message:"Unable to update return policy."});}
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
    const data=await pool.query(`SELECT v.id AS product_variant_id,p.name AS product_name,v.variant_name,v.sku_code,v.tracking_policy,v.base_unit_id,(UPPER(BTRIM(v.sku_code))=UPPER(BTRIM($1)) OR EXISTS(SELECT 1 FROM product_barcodes bx WHERE bx.product_variant_id=v.id AND bx.deleted_at IS NULL AND UPPER(BTRIM(bx.barcode_value))=UPPER(BTRIM($1)))) AS exact_code_match,
      price.price_per_base_unit::text AS selling_price_per_base_unit,
      COALESCE((SELECT SUM(b.available_quantity) FROM inventory_balances b LEFT JOIN inventory_batches ib ON ib.id=b.batch_id WHERE b.product_variant_id=v.id AND b.location_id=$2 AND (ib.expiry_date IS NULL OR ib.expiry_date >= (NOW() AT TIME ZONE 'Asia/Dhaka')::date)),0)::text AS available_quantity,
      COALESCE((SELECT json_agg(json_build_object('unit_id',u.id,'name',u.name,'conversion_factor',vu.conversion_factor::text,'allows_fraction',u.allows_fraction,'selling_price',round(price.price_per_base_unit*vu.conversion_factor,4)::text) ORDER BY u.name) FROM product_variant_units vu JOIN units u ON u.id=vu.unit_id WHERE vu.product_variant_id=v.id AND vu.is_sale_unit AND u.is_active AND u.deleted_at IS NULL),'[]'::json) AS units
      FROM product_variants v JOIN products p ON p.id=v.product_id CROSS JOIN pos_settings s
      LEFT JOIN product_variant_selling_prices price ON price.product_variant_id=v.id AND price.base_unit_id=v.base_unit_id
      WHERE s.singleton AND v.is_active AND v.deleted_at IS NULL AND p.is_active AND p.deleted_at IS NULL
      AND (p.name ILIKE '%'||$1||'%' OR v.variant_name ILIKE '%'||$1||'%' OR v.sku_code ILIKE '%'||$1||'%' OR EXISTS(SELECT 1 FROM product_barcodes b WHERE b.product_variant_id=v.id AND b.deleted_at IS NULL AND b.barcode_value ILIKE '%'||$1||'%') OR EXISTS(SELECT 1 FROM brands br WHERE br.id=p.brand_id AND br.name ILIKE '%'||$1||'%') OR EXISTS(SELECT 1 FROM medicines m JOIN generic_names g ON g.id=m.generic_name_id WHERE m.product_variant_id=v.id AND g.name ILIKE '%'||$1||'%'))
      ORDER BY exact_code_match DESC,p.name,v.variant_name LIMIT 100`,[parsed.data.search,location.rows[0].id]);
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
router.get("/reports/summary",requirePermission("sales.report.view"),async (req,res)=>{
  const q=z.object({from:z.iso.date(),to:z.iso.date()}).safeParse(req.query);
  if(!q.success||q.data.from>q.data.to)return res.status(400).json({success:false,message:"Choose a valid date range."});
  try{
    const totals=await pool.query(`SELECT count(*)::int AS sale_count,COALESCE(sum(grand_total),0)::text AS gross_sales,COALESCE(sum(change_amount),0)::text AS change_given FROM sales WHERE status='POSTED' AND (sale_date AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date`,[q.data.from,q.data.to]);
    const methods=await pool.query(`SELECT p.payment_method,sum(p.amount)::text AS received FROM sale_payments p JOIN sales s ON s.id=p.sale_id WHERE s.status='POSTED' AND (s.sale_date AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date GROUP BY p.payment_method ORDER BY p.payment_method`,[q.data.from,q.data.to]);
    const returns=await pool.query(`SELECT count(*)::int AS return_count,COALESCE(sum(refund_amount),0)::text AS refunds,COALESCE(sum(credit_amount),0)::text AS store_credit_issued,COALESCE(sum(due_reduction),0)::text AS return_due_reduction FROM pos_sale_returns WHERE (created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date`,[q.data.from,q.data.to]);
    const collections=await pool.query(`SELECT payment_method,sum(amount)::text AS received FROM sale_due_payments WHERE (received_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date GROUP BY payment_method ORDER BY payment_method`,[q.data.from,q.data.to]);
    const reversals=await pool.query(`SELECT p.payment_method,sum(p.amount)::text AS reversed FROM sale_due_payment_reversals r JOIN sale_due_payments p ON p.id=r.payment_id WHERE (r.created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date GROUP BY p.payment_method ORDER BY p.payment_method`,[q.data.from,q.data.to]);
    const items=await pool.query(`SELECT i.product_variant_id,COALESCE(i.product_name_snapshot,p.name) AS product_name,COALESCE(i.variant_name_snapshot,v.variant_name) AS variant_name,COALESCE(i.unit_name_snapshot,u.name) AS unit_name,sum(i.quantity)::text AS quantity,sum(i.line_total)::text AS sales_before_invoice_discount FROM sale_items i JOIN sales s ON s.id=i.sale_id JOIN product_variants v ON v.id=i.product_variant_id JOIN products p ON p.id=v.product_id JOIN units u ON u.id=i.unit_id WHERE s.status='POSTED' AND (s.sale_date AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date GROUP BY i.product_variant_id,COALESCE(i.product_name_snapshot,p.name),COALESCE(i.variant_name_snapshot,v.variant_name),COALESCE(i.unit_name_snapshot,u.name) ORDER BY sum(i.line_total) DESC LIMIT 100`,[q.data.from,q.data.to]);
    const staff=await pool.query(`SELECT s.created_by,COALESCE(u.name,'Former user') AS cashier,count(*)::int AS sale_count,sum(s.grand_total)::text AS sales_total FROM sales s LEFT JOIN "user" u ON u.id=s.created_by WHERE s.status='POSTED' AND (s.sale_date AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date GROUP BY s.created_by,u.name ORDER BY sum(s.grand_total) DESC LIMIT 100`,[q.data.from,q.data.to]);
    const profit=await pool.query(`WITH item_cost AS (SELECT i.sale_id,i.id,count(a.id) AS allocations,count(mc.stock_movement_id) AS costed,COALESCE(-sum(mc.cost_delta),0) AS cost FROM sale_items i LEFT JOIN sale_item_allocations a ON a.sale_item_id=i.id LEFT JOIN inventory_movement_costs mc ON mc.stock_movement_id=a.stock_movement_id GROUP BY i.sale_id,i.id),cost AS (SELECT sale_id,bool_and(allocations>0 AND allocations=costed) AS complete,sum(cost) AS cost FROM item_cost GROUP BY sale_id) SELECT count(*) FILTER (WHERE c.complete)::int AS fully_costed_sales,count(*) FILTER (WHERE NOT COALESCE(c.complete,false))::int AS uncosted_sales,COALESCE(sum(s.grand_total-c.cost) FILTER (WHERE c.complete),0)::text AS known_gross_profit FROM sales s LEFT JOIN cost c ON c.sale_id=s.id WHERE s.status='POSTED' AND (s.sale_date AT TIME ZONE 'Asia/Dhaka')::date BETWEEN $1::date AND $2::date`,[q.data.from,q.data.to]);
    return res.json({success:true,data:{...totals.rows[0],...returns.rows[0],...profit.rows[0],payments:methods.rows,due_collections:collections.rows,due_payment_reversals:reversals.rows,items:items.rows,cashiers:staff.rows,from:q.data.from,to:q.data.to}});
  }catch(error){console.error("Sales summary error",error);return res.status(500).json({success:false,message:"Unable to load sales summary."});}
});
router.get("/dues",requirePermission("sales.view"),async (req,res)=>{
  const parsed=z.object({page:z.coerce.number().int().min(1).max(1000000).default(1),search:z.string().trim().max(100).default("")}).safeParse(req.query);
  if(!parsed.success)return res.status(400).json({success:false,message:"Invalid customer dues search."});
  try {
    const {page,search}=parsed.data;
    const rows=await pool.query(`WITH outstanding AS (
      SELECT s.id,s.invoice_number,s.sale_date,c.full_name AS customer_name,c.phone,
        GREATEST(s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(dp.amount) FROM sale_due_payments dp WHERE dp.sale_id=s.id AND NOT EXISTS(SELECT 1 FROM sale_due_payment_reversals dr WHERE dr.payment_id=dp.id)),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0),0) AS due
      FROM sales s JOIN customers c ON c.id=s.customer_id
      WHERE s.status='POSTED' AND ($1='' OR strpos(lower(c.full_name),lower($1))>0 OR strpos(lower(COALESCE(c.phone,'')),lower($1))>0 OR strpos(lower(s.invoice_number),lower($1))>0)
    ) SELECT id,invoice_number,sale_date,customer_name,phone,due::text FROM outstanding WHERE due>0 ORDER BY sale_date,id LIMIT 26 OFFSET $2`,[search,(page-1)*25]);
    return res.json({success:true,data:rows.rows.slice(0,25),pagination:{page,hasNextPage:rows.rows.length>25}});
  }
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
  if(input.data.expected_credit_amount===undefined||input.data.expected_due_reduction===undefined)return res.status(400).json({success:false,message:"Review the return amounts before posting."});
  try {const result=await postSaleReturn(id.data,input.data,req.authUser.id);return res.status(result.replayed?200:201).json({success:true,data:result});}
  catch(error){if(error instanceof ReturnError)return res.status(409).json({success:false,message:error.message});console.error("Sale return error",error);return res.status(500).json({success:false,message:"Unable to post the return."});}
});
router.post("/:id/returns/preview",requirePermission("sales.return"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id),input=returnSchema.safeParse(req.body);
  if(!id.success||!input.success||!req.authUser)return res.status(400).json({success:false,message:"Check the returned quantities and reason."});
  try{const result=await postSaleReturn(id.data,input.data,req.authUser.id,true);return res.json({success:true,data:result});}
  catch(error){if(error instanceof ReturnError)return res.status(409).json({success:false,message:error.message});console.error("Return preview error",error);return res.status(500).json({success:false,message:"Unable to preview the return."});}
});
router.post("/:id/due-payments",requirePermission("sales.due.collect"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id),input=duePaymentSchema.safeParse(req.body);
  if(!id.success||!input.success||!req.authUser)return res.status(400).json({success:false,message:"Enter valid payment details."});
  try{const result=await collectDue(id.data,input.data,req.authUser.id);return res.status(result.replayed?200:201).json({success:true,data:result});}
  catch(error){if(error instanceof DuePaymentError)return res.status(409).json({success:false,message:error.message});console.error("Due collection error",error);return res.status(500).json({success:false,message:"Unable to record the due payment."});}
});
router.post("/:id/due-payments/:paymentId/reversal",requirePermission("sales.due.correct"),async (req,res)=>{
  const params=z.object({id:z.string().uuid(),paymentId:z.string().uuid()}).safeParse(req.params),input=duePaymentReversalSchema.safeParse(req.body);
  if(!params.success||!input.success||!req.authUser)return res.status(400).json({success:false,message:"Enter a reason for this correction."});
  try{const result=await reverseDuePayment(params.data.id,params.data.paymentId,input.data,req.authUser.id);return res.status(result.replayed?200:201).json({success:true,data:result});}
  catch(error){if(error instanceof DuePaymentError)return res.status(409).json({success:false,message:error.message});console.error("Due correction error",error);return res.status(500).json({success:false,message:"Unable to correct the due payment."});}
});
router.get("/:id",requirePermission("sales.view"),async (req,res)=>{
  const id=z.string().uuid().safeParse(req.params.id);if(!id.success)return res.status(400).json({success:false,message:"Invalid sale."});
  try {
    const result=await pool.query(`SELECT s.*,l.name AS location_name,c.full_name AS customer_name,settings.return_window_days,((s.sale_date AT TIME ZONE 'Asia/Dhaka')::date+settings.return_window_days)::text AS return_eligible_until,((NOW() AT TIME ZONE 'Asia/Dhaka')::date<=(s.sale_date AT TIME ZONE 'Asia/Dhaka')::date+settings.return_window_days) AS within_return_window,GREATEST(s.grand_total-(s.amount_paid-s.change_amount)-COALESCE((SELECT sum(dp.amount) FROM sale_due_payments dp WHERE dp.sale_id=s.id AND NOT EXISTS(SELECT 1 FROM sale_due_payment_reversals dr WHERE dr.payment_id=dp.id)),0)-COALESCE((SELECT sum(due_reduction) FROM pos_sale_returns WHERE sale_id=s.id),0),0)::text AS due_amount FROM sales s JOIN inventory_locations l ON l.id=s.location_id LEFT JOIN customers c ON c.id=s.customer_id CROSS JOIN pos_settings settings WHERE settings.singleton AND s.id=$1`,[id.data]);
    if(!result.rowCount)return res.status(404).json({success:false,message:"Sale not found."});
    const items=await pool.query(`SELECT si.*,COALESCE(si.product_name_snapshot,p.name) AS product_name,COALESCE(si.variant_name_snapshot,v.variant_name) AS variant_name,COALESCE(si.unit_name_snapshot,u.name) AS unit_name,bu.name AS base_unit_name,COALESCE((SELECT json_agg(json_build_object('id',a.id,'batch_number',b.batch_number,'expiry_date',b.expiry_date,'base_quantity',a.base_quantity::text,'remaining_quantity',(a.base_quantity-COALESCE((SELECT sum(ra.base_quantity) FROM pos_sale_return_allocations ra WHERE ra.sale_allocation_id=a.id),0))::text)) FROM sale_item_allocations a LEFT JOIN inventory_batches b ON b.id=a.batch_id WHERE a.sale_item_id=si.id),'[]'::json) AS allocations FROM sale_items si JOIN product_variants v ON v.id=si.product_variant_id JOIN products p ON p.id=v.product_id JOIN units u ON u.id=si.unit_id LEFT JOIN units bu ON bu.id=v.base_unit_id WHERE si.sale_id=$1 ORDER BY si.line_number`,[id.data]);
    const payments=await pool.query("SELECT payment_method,amount,payment_reference FROM sale_payments WHERE sale_id=$1 ORDER BY created_at,id",[id.data]);
    const returns=await pool.query(`SELECT r.id,r.return_number,r.settlement_method,r.refund_amount,r.credit_amount,r.credit_customer_id,c.full_name AS credit_customer_name,r.due_reduction,r.reason,r.created_at,
      COALESCE((SELECT json_agg(json_build_object('product_name',COALESCE(si.product_name_snapshot,p.name),'variant_name',COALESCE(si.variant_name_snapshot,v.variant_name),'base_quantity',rl.base_quantity::text,'base_unit_name',bu.name,'disposition',rl.disposition) ORDER BY si.line_number) FROM pos_sale_return_lines rl JOIN sale_items si ON si.id=rl.sale_item_id JOIN product_variants v ON v.id=si.product_variant_id JOIN products p ON p.id=v.product_id LEFT JOIN units bu ON bu.id=v.base_unit_id WHERE rl.return_id=r.id),'[]'::json) AS items
      FROM pos_sale_returns r LEFT JOIN customers c ON c.id=r.credit_customer_id WHERE r.sale_id=$1 ORDER BY r.created_at DESC`,[id.data]);
    const duePayments=await pool.query("SELECT p.id,p.payment_method,p.amount,p.cash_received,p.cash_change,p.payment_reference,p.received_at,r.id AS reversal_id,r.reason AS reversal_reason,r.created_at AS reversed_at FROM sale_due_payments p LEFT JOIN sale_due_payment_reversals r ON r.payment_id=p.id WHERE p.sale_id=$1 ORDER BY p.received_at,p.id",[id.data]);
    return res.json({success:true,data:{...result.rows[0],items:items.rows,payments:payments.rows,returns:returns.rows,due_payments:duePayments.rows}});
  }catch(error){console.error("Sale detail error",error);return res.status(500).json({success:false,message:"Unable to load sale details."});}
});
export default router;
