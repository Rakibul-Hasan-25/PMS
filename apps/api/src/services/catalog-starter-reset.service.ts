import type { PoolClient } from "pg";
import { createProductInTransaction } from "../repositories/product.repository.js";

export interface StarterMedicine { brand:string; generic:string; strength:string; form:string; manufacturer:string; registration:string }

// These tables form the catalog, inventory, purchases and sales data explicitly
// selected for reset. TRUNCATE without CASCADE fails safely if an unlisted table
// references them. User accounts, suppliers, customers, locations and audit logs
// are intentionally outside the reset.
const tables = [
    "sale_due_payment_reversals","sale_due_payments","pos_sale_return_allocations","pos_sale_return_lines","pos_sale_returns","pos_checkout_commands","customer_credit_applications","customer_credit_entries","sale_payments","sales_return_item_serials","sales_return_items","sales_returns","sale_item_serials","sale_item_allocations","sale_items","sales",
  "purchase_payments","purchase_return_items","purchase_returns","purchase_item_serials","inventory_serial_costs","inventory_movement_costs","purchase_items","purchases",
  "inventory_opening_stock_commands","inventory_serial_reconciliations","serial_stock_count_items","serial_stock_count_variants","serial_stock_counts",
  "stock_count_items","stock_counts","inventory_adjustment_items","inventory_adjustments","stock_movements","stock_transfer_items","stock_transfers",
  "inventory_reorder_levels","inventory_balances","inventory_serials","inventory_batches",
  "medicine_reference_library","product_variant_selling_prices","medicines","product_barcodes","product_variant_attribute_values","product_variants","product_variant_units","products","product_attribute_definitions",
  "product_categories","departments","brands","units","generic_names","medicine_strengths","dosage_forms","manufacturers","medicine_categories",
];
const protectedTruncates = [
  ["stock_movements","stock_movements_no_truncate_trigger"],
  ["inventory_movement_costs","inventory_movement_cost_truncate_trigger"],
  ["inventory_serial_costs","inventory_serial_cost_truncate_trigger"],
  ["inventory_serial_reconciliations","inventory_serial_reconciliations_no_truncate"],
];

export async function resetCatalogAndSeed(client:PoolClient, records:StarterMedicine[]) {
  if (!records.length) throw new Error("No starter medicines supplied.");
  for (const [table,trigger] of protectedTruncates) await client.query(`ALTER TABLE "${table}" DISABLE TRIGGER "${trigger}"`);
  await client.query(`TRUNCATE TABLE ${tables.map(table=>`"${table}"`).join(", ")}`);
  for (const [table,trigger] of protectedTruncates) await client.query(`ALTER TABLE "${table}" ENABLE TRIGGER "${trigger}"`);

  const department=(await client.query<{id:string}>("INSERT INTO departments(code,name) VALUES ('PHARMACY','Pharmacy') RETURNING id")).rows[0]!.id;
  const category=(await client.query<{id:string}>("INSERT INTO product_categories(department_id,name,product_type) VALUES ($1,'Medicines','MEDICINE') RETURNING id",[department])).rows[0]!.id;
  for (const name of ["Medical Devices","Healthcare Products","Surgical & Dressing","Vitamins & Supplements"]) await client.query("INSERT INTO product_categories(department_id,name,product_type) VALUES ($1,$2,'GENERAL')",[department,name]);
  const unitIds:Record<string,string>={};
  for (const [code,name,symbol,fraction] of [["PCS","Piece","pc",false],["TAB","Tablet","tab",false],["CAP","Capsule","cap",false],["STRIP","Strip",null,false],["BLISTER","Blister",null,false],["BOX","Box",null,false],["PACK","Pack",null,false],["BOTTLE","Bottle",null,false],["VIAL","Vial",null,false],["AMP","Ampoule","amp",false],["SACHET","Sachet",null,false],["TUBE","Tube",null,false],["KG","Kilogram","kg",true],["G","Gram","g",true],["L","Litre","L",true],["ML","Millilitre","ml",true],["M","Metre","m",true],["CM","Centimetre","cm",true],["PAIR","Pair",null,false],["DOZEN","Dozen",null,false],["CARTON","Carton",null,false],["ROLL","Roll",null,false],["SET","Set",null,false]] as const) {
    unitIds[code]=(await client.query<{id:string}>("INSERT INTO units(code,name,symbol,allows_fraction) VALUES ($1,$2,$3,$4) RETURNING id",[code,name,symbol,fraction])).rows[0]!.id;
  }
  const caches = new Map<string,Map<string,string>>();
  async function master(table:"brands"|"generic_names"|"medicine_strengths"|"dosage_forms"|"manufacturers", name:string) {
    if (!caches.has(table)) caches.set(table,new Map());
    const cache=caches.get(table)!;const key=name.toLowerCase();const cached=cache.get(key);if(cached)return cached;
    const id=(await client.query<{id:string}>(table==="brands"?"INSERT INTO brands(name,product_type) VALUES ($1,'MEDICINE') RETURNING id":`INSERT INTO ${table}(name) VALUES ($1) RETURNING id`,[name])).rows[0]!.id;
    cache.set(key,id);return id;
  }
  // Complete all master data before creating product records.
  for (const item of records) {
    await master("brands",item.brand);await master("generic_names",item.generic);await master("medicine_strengths",item.strength);await master("dosage_forms",item.form);await master("manufacturers",item.manufacturer);
  }
  for (const item of records) {
    const brand=await master("brands",item.brand),generic=await master("generic_names",item.generic),strength=await master("medicine_strengths",item.strength),form=await master("dosage_forms",item.form),manufacturer=await master("manufacturers",item.manufacturer);
    const dosage=item.form.toLowerCase();
    const unit=unitIds[dosage.includes("tablet")?"TAB":dosage.includes("capsule")?"CAP":"PCS"]!;
    await createProductInTransaction(client,{
      productType:"MEDICINE",product:{name:`${item.brand} ${item.strength} ${item.form}`.replace(/\s+/g," "),category_id:category,brand_id:brand,description:`Source registry number: ${item.registration}. Verify details before use.`},
      variant:{tracking_policy:"BATCH_EXPIRY",base_unit_id:unit,units:[{unit_id:unit,conversion_factor:1,is_purchase_unit:true,is_sale_unit:true}],attributes:[],variantNameAttributeIds:[],barcodes:[]},
      medicine:{generic_name_id:generic,strength_id:strength,dosage_form_id:form,manufacturer_id:manufacturer,category_id:null},
    });
  }
  return {products:records.length,masters:Object.fromEntries([...caches].map(([name,values])=>[name,values.size]))};
}
