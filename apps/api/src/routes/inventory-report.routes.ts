import { Router } from "express";
import { z } from "zod";
import { pool } from "../config/database.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { requirePermission } from "../middleware/require-permission.js";
import { inventoryCostReportSchema, movementReportSchema } from "../validators/inventory-report.validator.js";

const router = Router();
router.use(authenticate, requirePermission("inventory.view"));

const querySchema = z.object({
  product_variant_id: z.string().uuid().optional(),
  location_id: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// FEFO candidates are read-only suggestions; actual sale posting must recheck
// availability and lock balances in the same transaction as the sale.
router.get("/fefo", async (req, res) => {
  const parsed = querySchema.extend({ product_variant_id: z.string().uuid() }).safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ success: false, message: "Invalid query parameters.", errors: parsed.error.issues }); return; }
  const { product_variant_id, location_id, page, limit } = parsed.data;
  const values: unknown[] = [product_variant_id];
  const location = location_id ? (values.push(location_id), `AND b.location_id=$${values.length}`) : "";
  const base = `FROM inventory_balances b JOIN inventory_batches ib ON ib.id=b.batch_id
    JOIN inventory_locations l ON l.id=b.location_id JOIN product_variants pv ON pv.id=b.product_variant_id
    JOIN products p ON p.id=pv.product_id
    WHERE b.product_variant_id=$1 AND b.available_quantity>0 AND (ib.expiry_date IS NULL OR ib.expiry_date>=CURRENT_DATE)
      AND l.deleted_at IS NULL AND l.is_active AND pv.deleted_at IS NULL AND pv.is_active AND p.deleted_at IS NULL AND p.is_active ${location}`;
  try {
    const count = await pool.query<{total:number}>(`SELECT COUNT(*)::int AS total ${base}`,values);
    const rows = await pool.query(`SELECT b.product_variant_id,b.location_id,l.name AS location_name,b.batch_id,ib.batch_number,ib.expiry_date,b.available_quantity,pv.base_unit_id ${base} ORDER BY ib.expiry_date ASC NULLS LAST,ib.id,b.location_id LIMIT $${values.length+1} OFFSET $${values.length+2}`, [...values,limit,(page-1)*limit]);
    const total=count.rows[0]?.total ?? 0;
    res.json({success:true,data:rows.rows,pagination:{page,limit,total,totalPages:Math.ceil(total/limit)}});
  } catch (error) { console.error("Inventory FEFO report error:",error); res.status(500).json({success:false,message:"Unable to load FEFO stock."}); }
});

// The half-open time interval is [from, to), permitting adjacent report pages
// and dates without double-counting boundary events.
router.get("/movements", async (req, res) => {
  const parsed = movementReportSchema.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({success:false,message:"Invalid report filters.",errors:parsed.error.issues}); return; }
  const q=parsed.data; const values:unknown[]=[]; const filters:string[]=[];
  const add=(expr:string,value:string|undefined)=>{if(value!==undefined){values.push(value);filters.push(expr.replace("?",`$${values.length}`));}};
  add("m.product_variant_id=?",q.product_variant_id); add("m.location_id=?",q.location_id);
  add("m.batch_id=?",q.batch_id); add("m.movement_type=?",q.movement_type);
  add("m.moved_at>=?::timestamptz",q.from); add("m.moved_at<?::timestamptz",q.to);
  add("COALESCE(ti.inventory_serial_id,sr.inventory_serial_id,sc.inventory_serial_id)=?",q.inventory_serial_id);
  const base=`FROM stock_movements m
    JOIN product_variants v ON v.id=m.product_variant_id JOIN products p ON p.id=v.product_id
    JOIN inventory_locations l ON l.id=m.location_id LEFT JOIN inventory_batches b ON b.id=m.batch_id
    LEFT JOIN stock_transfer_items ti ON ti.id=m.stock_transfer_item_id
    LEFT JOIN inventory_serial_reconciliations sr ON m.reference_type='SERIAL_RECONCILIATION' AND sr.id=m.reference_id
    LEFT JOIN serial_stock_count_items sc ON m.reference_type='SERIAL_STOCK_COUNT' AND sc.id=m.reference_id
    LEFT JOIN inventory_serials s ON s.id=COALESCE(ti.inventory_serial_id,sr.inventory_serial_id,sc.inventory_serial_id)
    ${filters.length ? `WHERE ${filters.join(" AND ")}` : ""}`;
  try {
    const count=await pool.query<{total:number}>(`SELECT COUNT(*)::int AS total ${base}`,values);
    const rows=await pool.query(`SELECT m.*,p.name AS product_name,v.variant_name,v.sku_code,l.name AS location_name,b.batch_number,s.id AS inventory_serial_id,s.serial_number ${base} ORDER BY m.moved_at DESC,m.id DESC LIMIT $${values.length+1} OFFSET $${values.length+2}`,[...values,q.limit,(q.page-1)*q.limit]);
    const total=count.rows[0]?.total ?? 0;
    res.json({success:true,data:rows.rows,pagination:{page:q.page,limit:q.limit,total,totalPages:Math.ceil(total/q.limit)},serial_coverage:"Linked transfer, serial reconciliation and serial count movements; opening stock and historical unlinked movements excluded"});
  } catch(error) { console.error("Inventory movement report error:",error); res.status(500).json({success:false,message:"Unable to load movement report."}); }
});

// Costs come from the immutable movement-cost ledger. Unknown or mismatched
// balances remain visible with an explicit valuation status.
router.get("/cost-coverage", async (req,res) => {
  const parsed=inventoryCostReportSchema.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({success:false,message:"Invalid report filters.",errors:parsed.error.issues}); return; }
  const q=parsed.data; const values:unknown[]=[]; const filters=["b.on_hand_quantity <> 0"];
  if(q.product_variant_id){values.push(q.product_variant_id);filters.push(`b.product_variant_id=$${values.length}`);}
  if(q.location_id){values.push(q.location_id);filters.push(`b.location_id=$${values.length}`);}
  const base=`FROM inventory_cost_balances b JOIN product_variants v ON v.id=b.product_variant_id JOIN products p ON p.id=v.product_id JOIN inventory_locations l ON l.id=b.location_id LEFT JOIN inventory_batches ib ON ib.id=b.batch_id WHERE ${filters.join(" AND ")}`;
  try {
    const count=await pool.query<{total:number}>(`SELECT COUNT(*)::int AS total ${base}`,values);
    const rows=await pool.query<{valuation_available:boolean}>(`SELECT b.inventory_balance_id,b.product_variant_id,p.name AS product_name,v.variant_name,v.sku_code,v.base_unit_id,b.tracking_policy,b.location_id,l.name AS location_name,b.batch_id,ib.batch_number,b.on_hand_quantity,b.reserved_quantity,b.available_quantity,b.movement_count,b.costed_movement_count,b.uncosted_movement_count,b.ledger_quantity,b.valuation_status,b.inventory_value,b.average_unit_cost,b.valuation_available,CASE WHEN b.valuation_available THEN 0 ELSE b.on_hand_quantity END AS unvalued_quantity,'BASE_UNIT'::text AS cost_unit_basis ${base} ORDER BY p.name,v.id,l.id,ib.id NULLS LAST LIMIT $${values.length+1} OFFSET $${values.length+2}`,[...values,q.limit,(q.page-1)*q.limit]);
    const total=count.rows[0]?.total ?? 0;
    res.json({success:true,data:rows.rows,pagination:{page:q.page,limit:q.limit,total,totalPages:Math.ceil(total/q.limit)},valuation_available:rows.rows.some(row=>row.valuation_available),cost_method:"WEIGHTED_AVERAGE_PER_LOCATION_AND_BATCH"});
  } catch(error) { console.error("Inventory cost coverage error:",error); res.status(500).json({success:false,message:"Unable to load cost coverage report."}); }
});

export default router;