import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { Pool } from "pg";
import { openingStockSchema } from "../src/validators/inventory.validator.js";
import { purchaseSchema } from "../src/validators/purchase.validator.js";

// Only the isolated-cluster runner should set this marker and DATABASE_URL.
const enabled = process.env.PMS_ISOLATED_INTEGRATION === "1";
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
let record: typeof import("../src/services/inventory.service.js").recordOpeningStock;
let transfers: typeof import("../src/repositories/stock-transfer.repository.js");
let counts: typeof import("../src/repositories/stock-count.repository.js");
let purchases: typeof import("../src/repositories/purchase.repository.js");
const location = randomUUID(), destination = randomUUID(), unit = randomUUID(), product = randomUUID();
const quantityVariant = randomUUID(), batchVariant = randomUUID(), serialVariant = randomUUID();
const user = "integration-user";

before(async () => {
  if (!enabled) return;
  // Better Auth owns the user table; the inventory migrations need its ID.
  await pool.query('CREATE TABLE "user" (id text PRIMARY KEY)');
  await pool.query('CREATE TABLE schema_migrations (migration_name text PRIMARY KEY)');
  await pool.query('INSERT INTO "user" (id) VALUES ($1)', [user]);
  const migrations = (await readdir(new URL("../migrations/", import.meta.url)))
    .filter(name => /^\d+_.+\.sql$/.test(name)).sort();
  for (const migration of migrations) {
    // The runner requires an existing 001-011 legacy baseline. The checked-in
    // history diverges: 003 drops these legacy fields while 014 expects them.
    // This empty-database fixture models the required legacy baseline explicitly.
    if (migration.startsWith("012_")) await pool.query("ALTER TABLE medicines DROP COLUMN product_name, DROP COLUMN generic_name, DROP COLUMN strength, DROP COLUMN dosage_form, DROP COLUMN manufacturer, DROP COLUMN category, ADD COLUMN generic_name_id uuid, ADD COLUMN strength_id uuid, ADD COLUMN dosage_form_id uuid, ADD COLUMN manufacturer_id uuid, ADD COLUMN category_id uuid");
    try { await pool.query(await readFile(new URL(`../migrations/${migration}`, import.meta.url), "utf8")); }
    catch (error) { throw new Error(`Migration ${migration} failed`, {cause:error}); }
  }
  await pool.query("INSERT INTO inventory_locations (id,code,name) VALUES ($1,'TEST','Test')", [location]);
  await pool.query("INSERT INTO inventory_locations (id,code,name) VALUES ($1,'DEST','Destination')", [destination]);
  await pool.query("INSERT INTO units (id,code,name,allows_fraction) VALUES ($1,'INTTEST','Integration Test Unit',false)", [unit]);
  await pool.query("INSERT INTO products (id,name) VALUES ($1,'Test')", [product]);
  for (const [id,policy] of [[quantityVariant,"QUANTITY"],[batchVariant,"BATCH_EXPIRY"],[serialVariant,"SERIAL"]]) {
    await pool.query("INSERT INTO product_variants (id,product_id,variant_name,sku_code,tracking_policy) VALUES ($1,$2,$3,$3,$4)",[id,product,id,policy]);
    await pool.query("INSERT INTO product_variant_units (product_variant_id,unit_id,conversion_factor) VALUES ($1,$2,1)",[id,unit]);
    await pool.query("UPDATE product_variants SET base_unit_id=$2 WHERE id=$1",[id,unit]);
  }
  record = (await import("../src/services/inventory.service.js")).recordOpeningStock;
  transfers = await import("../src/repositories/stock-transfer.repository.js");
  counts = await import("../src/repositories/stock-count.repository.js");
  purchases = await import("../src/repositories/purchase.repository.js");
});
after(async () => { await pool.end(); if (enabled) await (await import("../src/config/database.js")).pool.end(); });

test("POS defaults to an active outlet", {skip: !enabled}, async () => {
  const result=await pool.query("SELECT l.name,l.is_active,l.deleted_at FROM pos_settings s JOIN inventory_locations l ON l.id=s.selling_location_id WHERE s.singleton");
  assert.equal(result.rows[0].name,"Outlet");
  assert.equal(result.rows[0].is_active,true);
  assert.equal(result.rows[0].deleted_at,null);
});

test("staff and pharmacists can create customers and collect payments without default due-sale permission", {skip: !enabled}, async () => {
  const result=await pool.query<{role:string;permission:string}>(`SELECT r.code AS role,p.code AS permission FROM roles r JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id WHERE r.code IN ('STAFF','PHARMACIST') AND p.code IN ('sales.customer.manage','sales.due.collect','sales.due.create') ORDER BY r.code,p.code`);
  assert.deepEqual(result.rows,[{role:"PHARMACIST",permission:"sales.customer.manage"},{role:"PHARMACIST",permission:"sales.due.collect"},{role:"STAFF",permission:"sales.customer.manage"},{role:"STAFF",permission:"sales.due.collect"}]);
});

test("category creation saves its variant attribute definitions", {skip: !enabled}, async () => {
  const department=randomUUID();
  await pool.query("INSERT INTO departments(id,code,name) VALUES ($1,$2,$2)",[department,department]);
  const {createProductCategory} = await import("../src/repositories/product-category.repository.js");
  const category=await createProductCategory({department_id:department,name:"Test category with attributes",attributes:[{name:"Colour",data_type:"TEXT",unit_label:null,is_required:true},{name:"Weight",data_type:"NUMBER",unit_label:"kg",is_required:false}]});
  const result=await pool.query("SELECT name, data_type, unit_label, is_required FROM product_attribute_definitions WHERE category_id=$1 ORDER BY name",[category.id]);
  assert.deepEqual(result.rows,[{name:"Colour",data_type:"TEXT",unit_label:null,is_required:true},{name:"Weight",data_type:"NUMBER",unit_label:"kg",is_required:false}]);
});

test("general products can move into the Pharmacy department", {skip: !enabled}, async () => {
  process.env.BETTER_AUTH_URL ??= "http://localhost:3001";
  process.env.BETTER_AUTH_SECRET ??= "isolated-integration-test-secret-at-least-32-characters";
  const { updateProductInTransaction, createProduct } = await import("../src/repositories/product.repository.js");
  const pharmacy=randomUUID(), other=randomUUID(), deviceCategory=randomUUID(), otherCategory=randomUUID(), device=randomUUID();
  await pool.query("INSERT INTO departments(id,code,name) VALUES ($1,'PHARMACY-TEST','Pharmacy'),($2,'OTHER-TEST','Other')",[pharmacy,other]);
  await pool.query("INSERT INTO product_categories(id,department_id,name) VALUES ($1,$2,'Devices'),($3,$4,'Other')",[deviceCategory,pharmacy,otherCategory,other]);
  await pool.query("INSERT INTO products(id,category_id,name) VALUES ($1,$2,'Test monitor')",[device,otherCategory]);
  const client=await pool.connect();
  try { await client.query("BEGIN"); await updateProductInTransaction(client,device,{category_id:deviceCategory}); await client.query("COMMIT"); }
  catch(error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
  assert.equal((await pool.query("SELECT category_id FROM products WHERE id=$1",[device])).rows[0].category_id,deviceCategory);
  await assert.rejects(createProduct({productType:"MEDICINE",product:{category_id:otherCategory,brand_id:null}} as never),/PRODUCT_DEPARTMENT_TYPE_MISMATCH/);
  await pool.query("UPDATE product_categories SET product_type='GENERAL' WHERE id=$1",[deviceCategory]);
  await assert.rejects(createProduct({productType:"MEDICINE",product:{category_id:deviceCategory,brand_id:null}} as never),/PRODUCT_CATEGORY_TYPE_MISMATCH/);
  const {updateProductCategory}=await import("../src/repositories/product-category.repository.js");
  await assert.rejects(updateProductCategory(deviceCategory,{product_type:"MEDICINE"}),/CATEGORY_PRODUCT_TYPE_IN_USE/);
});

test("combined product save commits all edits and rolls back on invalid units", {skip: !enabled}, async () => {
  process.env.BETTER_AUTH_URL ??= "http://localhost:3001";
  process.env.BETTER_AUTH_SECRET ??= "isolated-integration-test-secret-at-least-32-characters";
  const {applyCombinedProductUpdate} = await import("../src/routes/product-combined-update.routes.js");
  const department=randomUUID(), category=randomUUID(), productId=randomUUID(), variant=randomUUID(), attribute=randomUUID(), extraUnit=randomUUID();
  await pool.query("INSERT INTO departments(id,code,name) VALUES ($1,$2,$2)",[department,department]);
  await pool.query("INSERT INTO product_categories(id,department_id,name) VALUES ($1,$2,'Combined test')",[category,department]);
  await pool.query("INSERT INTO products(id,category_id,name) VALUES ($1,$2,'Combined test')",[productId,category]);
  await pool.query("INSERT INTO product_variants(id,product_id,variant_name,sku_code) VALUES ($1,$2,'Standard',$3)",[variant,productId,`COMBINED-${variant}`]);
  await pool.query("INSERT INTO product_variant_units(product_variant_id,unit_id,conversion_factor) VALUES ($1,$2,1)",[variant,unit]);
  await pool.query("UPDATE product_variants SET base_unit_id=$2 WHERE id=$1",[variant,unit]);
  await pool.query("INSERT INTO units(id,code,name) VALUES ($1,$2,$2)",[extraUnit,extraUnit]);
  await pool.query("INSERT INTO product_attribute_definitions(id,category_id,name) VALUES ($1,$2,'Combined flavor')",[attribute,category]);
  const data={product:{name:"Updated combined test",category_id:category,brand_id:null,description:null},variants:[{id:variant,original_unit_ids:[unit],original_attribute_ids:[],units:[{unit_id:unit,conversion_factor:1,is_purchase_unit:true,is_sale_unit:true},{unit_id:extraUnit,conversion_factor:12,is_purchase_unit:true,is_sale_unit:true}],attributes:[{id:attribute,value:"Spicy",use_in_name:false}],update_name:false}]};
  const transaction=async (input:typeof data)=>{const client=await pool.connect();try{await client.query("BEGIN");await applyCombinedProductUpdate(client,productId,input,user);await client.query("COMMIT");}catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}};
  await assert.rejects(transaction({...data,variants:[{...data.variants[0]!,units:[...data.variants[0]!.units,{unit_id:randomUUID(),conversion_factor:2,is_purchase_unit:true,is_sale_unit:true}]}]}),/unit is inactive or unavailable/i);
  assert.equal((await pool.query("SELECT name FROM products WHERE id=$1",[productId])).rows[0].name,"Combined test");
  assert.equal(Number((await pool.query("SELECT count(*) FROM product_variant_units WHERE product_variant_id=$1",[variant])).rows[0].count),1);
  await transaction(data);
  assert.equal((await pool.query("SELECT name FROM products WHERE id=$1",[productId])).rows[0].name,"Updated combined test");
  assert.equal(Number((await pool.query("SELECT count(*) FROM product_variant_units WHERE product_variant_id=$1",[variant])).rows[0].count),2);
  assert.equal((await pool.query("SELECT value_text FROM product_variant_attribute_values WHERE product_variant_id=$1",[variant])).rows[0].value_text,"Spicy");
  await pool.query("UPDATE product_attribute_definitions SET deleted_at=NOW(),is_required=true WHERE id=$1",[attribute]);
  const afterArchive={...data,variants:[{...data.variants[0]!,original_unit_ids:[unit,extraUnit],original_attribute_ids:[attribute]}]};
  await transaction(afterArchive);
  assert.equal((await pool.query("SELECT value_text FROM product_variant_attribute_values WHERE product_variant_id=$1",[variant])).rows[0].value_text,"Spicy");
  await transaction({...afterArchive,variants:[{...afterArchive.variants[0]!,attributes:[]}]});
  assert.equal(Number((await pool.query("SELECT count(*) FROM product_variant_attribute_values WHERE product_variant_id=$1",[variant])).rows[0].count),0);
  await assert.rejects(transaction({...afterArchive,variants:[{...afterArchive.variants[0]!,original_attribute_ids:[]}]}),/attribute is unavailable/i);
  const newBase=randomUUID();await pool.query("INSERT INTO units(id,code,name) VALUES ($1,$2,$2)",[newBase,newBase]);
  const freshBase={...afterArchive,variants:[{...afterArchive.variants[0]!,base_unit_id:newBase,original_base_unit_id:unit,original_attribute_ids:[],attributes:[],units:[{unit_id:unit,conversion_factor:2,is_purchase_unit:true,is_sale_unit:true},{unit_id:extraUnit,conversion_factor:3,is_purchase_unit:true,is_sale_unit:true},{unit_id:newBase,conversion_factor:1,is_purchase_unit:true,is_sale_unit:true}]}]};
  await transaction(freshBase);assert.equal((await pool.query("SELECT base_unit_id FROM product_variants WHERE id=$1",[variant])).rows[0].base_unit_id,newBase);
  const unitChange={...afterArchive,variants:[{...afterArchive.variants[0]!,base_unit_id:extraUnit,original_base_unit_id:newBase,original_unit_ids:[unit,extraUnit,newBase],original_attribute_ids:[],attributes:[],units:[{unit_id:unit,conversion_factor:2,is_purchase_unit:true,is_sale_unit:true},{unit_id:extraUnit,conversion_factor:1,is_purchase_unit:true,is_sale_unit:true}]}]};
  await transaction(unitChange);
  assert.equal((await pool.query("SELECT base_unit_id FROM product_variants WHERE id=$1",[variant])).rows[0].base_unit_id,extraUnit);
  await pool.query("INSERT INTO stock_movements(product_variant_id,location_id,movement_type,quantity_delta) VALUES ($1,$2,'OPENING_STOCK',1),($1,$2,'SALE',-1)",[variant,location]);
  await assert.rejects(transaction({...unitChange,variants:[{...unitChange.variants[0]!,base_unit_id:unit,original_base_unit_id:extraUnit,original_unit_ids:[unit,extraUnit],units:[{unit_id:unit,conversion_factor:1,is_purchase_unit:true,is_sale_unit:true},{unit_id:extraUnit,conversion_factor:2,is_purchase_unit:true,is_sale_unit:true}]}]}),/Base unit cannot be changed/);
  assert.equal((await pool.query("SELECT base_unit_id FROM product_variants WHERE id=$1",[variant])).rows[0].base_unit_id,extraUnit);
});

test("opening stock posts once under concurrent retries and rejects changed payload", {skip: !enabled}, async () => {
  const input=openingStockSchema.parse({product_variant_id:quantityVariant,location_id:location,unit_id:unit,quantity:"10",idempotency_key:randomUUID()});
  const result=await Promise.all([record(input,user),record(input,user)]);
  assert.equal(result[0]!.movement_id,result[1]!.movement_id);
  assert.deepEqual(result.map(r=>r.replayed).sort(),[false,true]);
  await assert.rejects(record({...input,quantity:"11"},user),/different request/);
  const balance=await pool.query("SELECT on_hand_quantity::text AS quantity FROM inventory_balances WHERE product_variant_id=$1",[quantityVariant]);
  assert.equal(balance.rows[0].quantity,"10.00000000");
});

test("batch and serial opening stock enforce tracking and atomic rollback", {skip: !enabled}, async () => {
  const batch=openingStockSchema.parse({product_variant_id:batchVariant,location_id:location,unit_id:unit,quantity:"3",batch:{batch_number:"LOT-1",expiry_date:"2030-01-01"},idempotency_key:randomUUID()});
  await record(batch,user);
  const serial=openingStockSchema.parse({product_variant_id:serialVariant,location_id:location,unit_id:unit,quantity:"2",serial_numbers:["SER-1","SER-2"],idempotency_key:randomUUID()});
  await record(serial,user);
  await assert.rejects(record({...serial,idempotency_key:randomUUID(),serial_numbers:["SER-2","SER-3"]},user));
  const counts=await pool.query("SELECT COUNT(*)::int AS total FROM inventory_serials WHERE product_variant_id=$1",[serialVariant]);
  assert.equal(counts.rows[0].total,2);
  const stock=await pool.query("SELECT on_hand_quantity::text AS quantity FROM inventory_balances WHERE product_variant_id=$1",[serialVariant]);
  assert.equal(stock.rows[0].quantity,"2.00000000");
});

test("stock-outs subtract available balance and reject overspending", {skip: !enabled}, async () => {
  await pool.query("INSERT INTO stock_movements (product_variant_id,location_id,movement_type,quantity_delta) VALUES ($1,$2,'SALE',-4)",[quantityVariant,location]);
  await assert.rejects(pool.query("INSERT INTO stock_movements (product_variant_id,location_id,movement_type,quantity_delta) VALUES ($1,$2,'SALE',-7)",[quantityVariant,location]),/Insufficient available stock/);
  const balance=await pool.query("SELECT on_hand_quantity::text AS quantity FROM inventory_balances WHERE product_variant_id=$1",[quantityVariant]);
  assert.equal(balance.rows[0].quantity,"6.00000000");
});

test("transfer dispatch and receipt move stock exactly once", {skip: !enabled}, async () => {
  const transfer=await transfers.create({source_location_id:location,destination_location_id:destination,items:[{product_variant_id:quantityVariant,unit_id:unit,quantity:2}]},user);
  const id=transfer!.id as string;
  await transfers.transition(id,"submit",user);
  await transfers.transition(id,"approve",user);
  await transfers.dispatch(id,user);
  await transfers.dispatch(id,user); // A retry must not duplicate movements.
  await transfers.complete(id,user);
  const balances=await pool.query("SELECT location_id,on_hand_quantity::text AS quantity FROM inventory_balances WHERE product_variant_id=$1",[quantityVariant]);
  assert.equal(balances.rows.find(row=>row.location_id===location).quantity,"4.00000000");
  assert.equal(balances.rows.find(row=>row.location_id===destination).quantity,"2.00000000");
});

test("serial transfer cancellation restores original location and writes linked reversal", {skip: !enabled}, async () => {
  const serial = await pool.query("SELECT id FROM inventory_serials WHERE product_variant_id=$1 AND serial_number='SER-1'", [serialVariant]);
  const transfer = await transfers.create({source_location_id:location,destination_location_id:destination,items:[{product_variant_id:serialVariant,unit_id:unit,quantity:1,inventory_serial_id:serial.rows[0].id}]},user);
  const id=transfer!.id as string;
  await transfers.transition(id,"submit",user);
  await transfers.transition(id,"approve",user);
  await transfers.dispatch(id,user);
  const transit=await pool.query("SELECT current_location_id FROM inventory_serials WHERE id=$1",[serial.rows[0].id]);
  assert.equal(transit.rows[0].current_location_id,null);
  await transfers.transition(id,"cancel",user);
  await transfers.transition(id,"cancel",user);
  const restored=await pool.query("SELECT current_location_id FROM inventory_serials WHERE id=$1",[serial.rows[0].id]);
  assert.equal(restored.rows[0].current_location_id,location);
  const movements=await pool.query("SELECT movement_type,location_id,stock_transfer_item_id FROM stock_movements WHERE reference_type='STOCK_TRANSFER' AND reference_id=$1 ORDER BY movement_type",[id]);
  assert.equal(movements.rows.length,2);
  assert.equal(movements.rows[0].stock_transfer_item_id,movements.rows[1].stock_transfer_item_id);
  assert.deepEqual(movements.rows.map(m=>m.movement_type),["TRANSFER_IN","TRANSFER_OUT"]);
});

test("stock counts detect intervening net-zero movements before posting", {skip: !enabled}, async () => {
  const count=await counts.create({items:[{product_variant_id:quantityVariant,location_id:location,unit_id:unit,counted_quantity:4}]},user);
  const id=count!.id as string;
  await counts.transition(id,"start",user);
  const started=await counts.get(id);
  await counts.updateItem(id,started!.items[0].id,{counted_quantity:4},user);
  await counts.transition(id,"submit",user);
  await counts.transition(id,"approve",user);
  await pool.query("INSERT INTO stock_movements (product_variant_id,location_id,movement_type,quantity_delta) VALUES ($1,$2,'CORRECTION',1),($1,$2,'CORRECTION',-1)",[quantityVariant,location]);
  await assert.rejects(counts.post(id,user),/COUNT_STALE/);
  await counts.transition(id,"start",user);
  await counts.updateItem(id,started!.items[0].id,{counted_quantity:3},user);
  await counts.transition(id,"submit",user);
  await counts.transition(id,"approve",user);
  await counts.post(id,user);
  const balance=await pool.query("SELECT on_hand_quantity::text AS quantity FROM inventory_balances WHERE product_variant_id=$1 AND location_id=$2",[quantityVariant,location]);
  assert.equal(balance.rows[0].quantity,"3.00000000");
});

test("purchase receiving is atomic and idempotent, including batches and serials", {skip: !enabled}, async () => {
  const supplier=await purchases.saveSupplier(null,{name:"Integration supplier"},user);
  const input=purchaseSchema.parse({supplier_id:supplier.id,location_id:location,items:[
    {product_variant_id:batchVariant,unit_id:unit,quantity:"5",unit_cost:"10",selling_price:"15.25",batch_number:"PURCHASE-LOT",expiry_date:"2030-02-01"},
    {product_variant_id:serialVariant,unit_id:unit,quantity:"1",unit_cost:"20",selling_price:"30",serial_numbers:["PURCHASE-SERIAL"]},
  ]});
  const draft=await purchases.create(input,user);
  const draftPrices=await pool.query("SELECT unit_cost::text,selling_price::text FROM purchase_items WHERE purchase_id=$1 ORDER BY line_number",[draft!.id]);
  assert.equal(draftPrices.rows[0].unit_cost,"10.0000");assert.equal(draftPrices.rows[0].selling_price,"15.2500");assert.equal(draftPrices.rows[1].selling_price,"30.0000");
  const line=(await pool.query("SELECT id FROM purchase_items WHERE purchase_id=$1 AND line_number=1",[draft!.id])).rows[0];
  await pool.query("UPDATE purchase_items SET selling_price=NULL WHERE id=$1",[line.id]);
  await assert.rejects(purchases.receive(draft!.id,user),/PURCHASE_SELLING_PRICE_REQUIRED/);
  assert.equal((await pool.query("SELECT count(*)::int AS total FROM product_variant_selling_prices WHERE product_variant_id=ANY($1::uuid[])",[[batchVariant,serialVariant]])).rows[0].total,0);
  await purchases.updateDraftSellingPrice(draft!.id,line.id,"15.25",user);
  await Promise.all([purchases.receive(draft!.id,user),purchases.receive(draft!.id,user)]);
  const receivedPrice=await pool.query("SELECT selling_price::text FROM purchase_items WHERE purchase_id=$1 AND line_number=1",[draft!.id]);assert.equal(receivedPrice.rows[0].selling_price,"15.2500");
  const currentPrices=await pool.query("SELECT product_variant_id,price_per_base_unit::text AS price FROM product_variant_selling_prices WHERE product_variant_id=ANY($1::uuid[])",[[batchVariant,serialVariant]]);
  assert.equal(Number(currentPrices.rows.find(r=>r.product_variant_id===batchVariant).price),15.25);
  assert.equal(Number(currentPrices.rows.find(r=>r.product_variant_id===serialVariant).price),30);
  const movements=await pool.query("SELECT COUNT(*)::int total FROM stock_movements WHERE reference_type='PURCHASE' AND reference_id=$1",[draft!.id]);
  assert.equal(movements.rows[0].total,2);
  const serial=await pool.query("SELECT serial_status,current_location_id FROM inventory_serials WHERE serial_number='PURCHASE-SERIAL'");
  assert.equal(serial.rows[0].current_location_id,location);
  const bad=purchaseSchema.parse({supplier_id:supplier.id,location_id:location,items:[{product_variant_id:serialVariant,unit_id:unit,quantity:"1",unit_cost:"20",selling_price:"40",serial_numbers:["SER-2"]}]});
  const conflict=await purchases.create(bad,user);
  await assert.rejects(purchases.receive(conflict!.id,user));
  const state=await pool.query("SELECT status FROM purchases WHERE id=$1",[conflict!.id]);
  assert.equal(state.rows[0].status,"DRAFT");
  const none=await pool.query("SELECT COUNT(*)::int total FROM stock_movements WHERE reference_type='PURCHASE' AND reference_id=$1",[conflict!.id]);
  assert.equal(none.rows[0].total,0);
  assert.equal(Number((await pool.query("SELECT price_per_base_unit FROM product_variant_selling_prices WHERE product_variant_id=$1",[serialVariant])).rows[0].price_per_base_unit),30);
  const box=randomUUID();
  await pool.query("INSERT INTO units(id,code,name,allows_fraction) VALUES ($1,'INTBOX','Integration Box',false)",[box]);
  await pool.query("INSERT INTO product_variant_units(product_variant_id,unit_id,conversion_factor) VALUES ($1,$2,10)",[quantityVariant,box]);
  const boxPurchase=purchaseSchema.parse({supplier_id:supplier.id,location_id:location,items:[{product_variant_id:quantityVariant,unit_id:box,quantity:"1",unit_cost:"75",selling_price:"100"}]});
  const boxDraft=await purchases.create(boxPurchase,user);
  await purchases.receive(boxDraft!.id,user);
  assert.equal(Number((await pool.query("SELECT price_per_base_unit FROM product_variant_selling_prices WHERE product_variant_id=$1",[quantityVariant])).rows[0].price_per_base_unit),10);
});

test("POS checkout posts once and rolls back when stock or price is invalid", {skip: !enabled}, async () => {
  const {checkoutSale}=await import("../src/services/sales-checkout.service.js");
  const request={idempotency_key:randomUUID(),location_id:location,items:[{product_variant_id:quantityVariant,unit_id:unit,quantity:"1",expected_unit_price:"10"}],payments:[{method:"CASH" as const,amount:"20"}]};
  const before=await pool.query("SELECT on_hand_quantity::text AS quantity FROM inventory_balances WHERE product_variant_id=$1 AND location_id=$2 AND batch_id IS NULL",[quantityVariant,location]);
  const first=await checkoutSale(request,user);const again=await checkoutSale(request,user);
  assert.equal(first.id,again.id);assert.equal(again.replayed,true);
  const saved=await pool.query("SELECT status,grand_total::text,change_amount::text FROM sales WHERE id=$1",[first.id]);
  assert.equal(saved.rows[0].status,"POSTED");assert.equal(Number(saved.rows[0].grand_total),10);assert.equal(Number(saved.rows[0].change_amount),10);
  assert.equal(Number((await pool.query("SELECT on_hand_quantity FROM inventory_balances WHERE product_variant_id=$1 AND location_id=$2 AND batch_id IS NULL",[quantityVariant,location])).rows[0].on_hand_quantity),Number(before.rows[0].quantity)-1);
  await assert.rejects(checkoutSale({...request,idempotency_key:randomUUID(),items:[{...request.items[0]!,quantity:"999999"}]},user),/Insufficient/);
  await assert.rejects(checkoutSale({...request,idempotency_key:randomUUID(),items:[{...request.items[0]!,expected_unit_price:"1"}]},user),/price changed/);
  assert.equal((await pool.query("SELECT count(*)::int AS total FROM sales WHERE status='POSTED'")).rows[0].total,1);
});

test("checkout allocates earliest expiry and records serials", {skip: !enabled}, async () => {
  const {checkoutSale}=await import("../src/services/sales-checkout.service.js");
  await record(openingStockSchema.parse({idempotency_key:randomUUID(),product_variant_id:batchVariant,location_id:location,unit_id:unit,quantity:"2",batch:{batch_number:"EARLIEST-POS",expiry_date:"2029-01-01"}}),user);
  const sale=await checkoutSale({idempotency_key:randomUUID(),location_id:location,items:[{product_variant_id:batchVariant,unit_id:unit,quantity:"3",expected_unit_price:"15.25"}],payments:[{method:"CASH",amount:"45.75"}]},user);
  const allocations=await pool.query("SELECT b.batch_number,a.base_quantity::text FROM sale_item_allocations a JOIN sale_items i ON i.id=a.sale_item_id JOIN inventory_batches b ON b.id=a.batch_id WHERE i.sale_id=$1 ORDER BY b.expiry_date",[sale.id]);
  assert.equal(allocations.rows[0].batch_number,"EARLIEST-POS");assert.equal(Number(allocations.rows[0].base_quantity),2);assert.equal(allocations.rows.length,2);
  const serial=(await pool.query("SELECT id FROM inventory_serials WHERE serial_number='PURCHASE-SERIAL'")).rows[0].id;
  const device=await checkoutSale({idempotency_key:randomUUID(),location_id:location,items:[{product_variant_id:serialVariant,unit_id:unit,quantity:"1",expected_unit_price:"30",serial_ids:[serial]}],payments:[{method:"CASH",amount:"30"}]},user);
  assert.equal((await pool.query("SELECT serial_status FROM inventory_serials WHERE id=$1",[serial])).rows[0].serial_status,"SOLD");
  assert.equal((await pool.query("SELECT count(*)::int AS total FROM sale_item_serials s JOIN sale_items i ON i.id=s.sale_item_id WHERE i.sale_id=$1",[device.id])).rows[0].total,1);
});

test("concurrent checkouts cannot oversell the last unit", {skip: !enabled}, async () => {
  const {checkoutSale}=await import("../src/services/sales-checkout.service.js");
  const variant=randomUUID();
  await pool.query("INSERT INTO product_variants(id,product_id,variant_name,sku_code,tracking_policy) VALUES($1,$2,'Last unit',($1::uuid)::text,'QUANTITY')",[variant,product]);
  await pool.query("INSERT INTO product_variant_units(product_variant_id,unit_id,conversion_factor) VALUES($1,$2,1)",[variant,unit]);
  await pool.query("UPDATE product_variants SET base_unit_id=$2 WHERE id=$1",[variant,unit]);
  await pool.query("INSERT INTO product_variant_selling_prices(product_variant_id,base_unit_id,price_per_base_unit) VALUES($1,$2,10)",[variant,unit]);
  await record(openingStockSchema.parse({idempotency_key:randomUUID(),product_variant_id:variant,location_id:location,unit_id:unit,quantity:"1"}),user);
  const make=()=>({idempotency_key:randomUUID(),location_id:location,items:[{product_variant_id:variant,unit_id:unit,quantity:"1",expected_unit_price:"10"}],payments:[{method:"CASH" as const,amount:"10"}]});
  const results=await Promise.allSettled([checkoutSale(make(),user),checkoutSale(make(),user)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(results.filter(r=>r.status==="rejected").length,1);
  assert.equal(Number((await pool.query("SELECT on_hand_quantity FROM inventory_balances WHERE product_variant_id=$1 AND location_id=$2",[variant,location])).rows[0].on_hand_quantity),0);
});

test("checkout records discount and split payments with correct change", {skip: !enabled}, async () => {
  const {checkoutSale}=await import("../src/services/sales-checkout.service.js");
  const result=await checkoutSale({idempotency_key:randomUUID(),location_id:location,discount_amount:"1",items:[{product_variant_id:quantityVariant,unit_id:unit,quantity:"1",expected_unit_price:"10"}],payments:[{method:"CARD",amount:"4"},{method:"CASH",amount:"10"}]},user);
  const s=(await pool.query("SELECT subtotal,discount_amount,grand_total,amount_paid,change_amount FROM sales WHERE id=$1",[result.id])).rows[0];
  assert.equal(Number(s.subtotal),10);assert.equal(Number(s.discount_amount),1);assert.equal(Number(s.grand_total),9);assert.equal(Number(s.amount_paid),14);assert.equal(Number(s.change_amount),5);
  assert.equal((await pool.query("SELECT count(*)::int AS total FROM sale_payments WHERE sale_id=$1",[result.id])).rows[0].total,2);
  await assert.rejects(checkoutSale({idempotency_key:randomUUID(),location_id:location,discount_amount:"11",items:[{product_variant_id:quantityVariant,unit_id:unit,quantity:"1",expected_unit_price:"10"}],payments:[{method:"CASH",amount:"10"}]},user),/Discount cannot exceed/);
});

test("sale returns preserve batches, discounts, idempotency and serial resale", {skip: !enabled}, async () => {
  const {checkoutSale}=await import("../src/services/sales-checkout.service.js");
  const {postSaleReturn}=await import("../src/services/sales-return.service.js");
  const creditCustomer=(await pool.query("INSERT INTO customers(full_name) VALUES('Return credit customer') RETURNING id")).rows[0].id;
  const sale=await checkoutSale({idempotency_key:randomUUID(),location_id:location,discount_amount:"1",items:[{product_variant_id:batchVariant,unit_id:unit,quantity:"2",expected_unit_price:"15.25"}],payments:[{method:"CASH",amount:"30"}]},user);
  const line=(await pool.query("SELECT id FROM sale_items WHERE sale_id=$1",[sale.id])).rows[0].id;
  const allocation=(await pool.query("SELECT id,batch_id FROM sale_item_allocations WHERE sale_item_id=$1",[line])).rows[0];
  const request={idempotency_key:randomUUID(),reason:"Unopened product",settlement_method:"CUSTOMER_CREDIT" as const,credit_customer_id:creditCustomer,items:[{sale_item_id:line,disposition:"RESTOCK" as const,allocations:[{allocation_id:allocation.id,base_quantity:"1"}]}]};
  const {credit_customer_id:ignoredCustomer,...anonymousReturn}=request;void ignoredCustomer;
  await assert.rejects(postSaleReturn(sale.id,{...anonymousReturn,idempotency_key:randomUUID()},user),/Select a customer/);
  await assert.rejects(postSaleReturn(sale.id,{...request,idempotency_key:randomUUID(),items:[{...request.items[0]!,allocations:[{allocation_id:allocation.id,base_quantity:"0.5"}]}]},user),/exceeds/);
  const preview=await postSaleReturn(sale.id,request,user,true);assert.equal(preview.preview,true);assert.equal(Number(preview.credit_amount),14.75);
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM pos_sale_returns WHERE sale_id=$1",[sale.id])).rows[0].count,0);
  await assert.rejects(postSaleReturn(sale.id,{...request,expected_credit_amount:"14",expected_due_reduction:"0"},user),/amounts changed/);
  const ret=await postSaleReturn(sale.id,request,user);assert.equal((await postSaleReturn(sale.id,request,user)).replayed,true);
  assert.equal(Number((await pool.query("SELECT credit_amount FROM pos_sale_returns WHERE id=$1",[ret.id])).rows[0].credit_amount),14.75);
  const other=await postSaleReturn(sale.id,{...request,idempotency_key:randomUUID()},user);
  assert.equal(Number((await pool.query("SELECT credit_amount FROM pos_sale_returns WHERE id=$1",[other.id])).rows[0].credit_amount),14.75);
  await assert.rejects(postSaleReturn(sale.id,{...request,idempotency_key:randomUUID()},user),/exceeds/);
  const serial=(await pool.query("SELECT id FROM inventory_serials WHERE serial_number='PURCHASE-SERIAL'")).rows[0].id;
  const serialLine=(await pool.query("SELECT i.id,i.sale_id,a.id AS allocation_id FROM sale_items i JOIN sale_item_serials ss ON ss.sale_item_id=i.id JOIN sale_item_allocations a ON a.sale_item_id=i.id WHERE ss.inventory_serial_id=$1",[serial])).rows[0];
  await postSaleReturn(serialLine.sale_id,{idempotency_key:randomUUID(),reason:"Device returned",settlement_method:"CUSTOMER_CREDIT",credit_customer_id:creditCustomer,items:[{sale_item_id:serialLine.id,disposition:"RESTOCK",allocations:[{allocation_id:serialLine.allocation_id,base_quantity:"1"}]}]},user);
  assert.equal((await pool.query("SELECT serial_status FROM inventory_serials WHERE id=$1",[serial])).rows[0].serial_status,"AVAILABLE");
  await checkoutSale({idempotency_key:randomUUID(),location_id:location,items:[{product_variant_id:serialVariant,unit_id:unit,quantity:"1",expected_unit_price:"30",serial_ids:[serial]}],payments:[{method:"CASH",amount:"30"}]},user);
  assert.equal((await pool.query("SELECT serial_status FROM inventory_serials WHERE id=$1",[serial])).rows[0].serial_status,"SOLD");
});

test("concurrent returns cannot refund a sold quantity twice", {skip: !enabled}, async () => {
  const {checkoutSale}=await import("../src/services/sales-checkout.service.js");const {postSaleReturn}=await import("../src/services/sales-return.service.js");
  const creditCustomer=(await pool.query("INSERT INTO customers(full_name) VALUES('Concurrent credit customer') RETURNING id")).rows[0].id;
  const sale=await checkoutSale({idempotency_key:randomUUID(),location_id:location,items:[{product_variant_id:quantityVariant,unit_id:unit,quantity:"1",expected_unit_price:"10"}],payments:[{method:"CASH",amount:"10"}]},user);
  const row=(await pool.query("SELECT i.id AS item_id,a.id AS allocation_id FROM sale_items i JOIN sale_item_allocations a ON a.sale_item_id=i.id WHERE i.sale_id=$1",[sale.id])).rows[0];
  const request=()=>({idempotency_key:randomUUID(),reason:"Returned",settlement_method:"CUSTOMER_CREDIT" as const,credit_customer_id:creditCustomer,items:[{sale_item_id:row.item_id,disposition:"RESTOCK" as const,allocations:[{allocation_id:row.allocation_id,base_quantity:"1"}]}]});
  const results=await Promise.allSettled([postSaleReturn(sale.id,request(),user),postSaleReturn(sale.id,request(),user)]);
  assert.equal(results.filter(r=>r.status==="fulfilled").length,1);assert.equal(results.filter(r=>r.status==="rejected").length,1);
  assert.equal(Number((await pool.query("SELECT sum(credit_amount) AS total FROM pos_sale_returns WHERE sale_id=$1",[sale.id])).rows[0].total),10);
});

test("customer dues record collections and returns reduce balance before cash", {skip: !enabled}, async () => {
  const {checkoutSale}=await import("../src/services/sales-checkout.service.js");const {collectDue,reverseDuePayment}=await import("../src/services/sales-due.service.js");const {postSaleReturn}=await import("../src/services/sales-return.service.js");
  const customer=(await pool.query("INSERT INTO customers(full_name) VALUES('Due test customer') RETURNING id")).rows[0].id;
  const request={idempotency_key:randomUUID(),location_id:location,customer_id:customer,allow_due:true,items:[{product_variant_id:quantityVariant,unit_id:unit,quantity:"3",expected_unit_price:"10"}],payments:[{method:"CASH" as const,amount:"5"}]};
  const sale=await checkoutSale(request,user);
  const collect={idempotency_key:randomUUID(),method:"CASH" as const,amount:"5",cash_received:"7"};const payment=await collectDue(sale.id,collect,user);
  const tender=(await pool.query("SELECT cash_received::text,cash_change::text FROM sale_due_payments WHERE id=$1",[payment.id])).rows[0];assert.equal(Number(tender.cash_received),7);assert.equal(Number(tender.cash_change),2);
  await assert.rejects(collectDue(sale.id,{...collect,idempotency_key:randomUUID(),cash_received:"4"},user),/cannot be less/);
  assert.equal((await collectDue(sale.id,collect,user)).id,payment.id);
  const item=(await pool.query("SELECT i.id,a.id AS allocation_id FROM sale_items i JOIN sale_item_allocations a ON a.sale_item_id=i.id WHERE i.sale_id=$1",[sale.id])).rows[0];
  const ret=await postSaleReturn(sale.id,{idempotency_key:randomUUID(),reason:"One returned",settlement_method:"CUSTOMER_CREDIT",items:[{sale_item_id:item.id,disposition:"RESTOCK",allocations:[{allocation_id:item.allocation_id,base_quantity:"1"}]}]},user);
  await assert.rejects(reverseDuePayment(sale.id,payment.id,{idempotency_key:randomUUID(),reason:"Wrong amount"},user),/manual review/);
  const row=(await pool.query("SELECT refund_amount,due_reduction FROM pos_sale_returns WHERE id=$1",[ret.id])).rows[0];assert.equal(Number(row.refund_amount),0);assert.equal(Number(row.due_reduction),10);
  await assert.rejects(collectDue(sale.id,{...collect,idempotency_key:randomUUID(),amount:"11"},user),/exceeds/);
  const concurrent=await Promise.allSettled([collectDue(sale.id,{...collect,idempotency_key:randomUUID(),amount:"6"},user),collectDue(sale.id,{...collect,idempotency_key:randomUUID(),amount:"6"},user)]);
  assert.equal(concurrent.filter(v=>v.status==="fulfilled").length,1);assert.equal(concurrent.filter(v=>v.status==="rejected").length,1);
  await collectDue(sale.id,{...collect,idempotency_key:randomUUID(),amount:"4"},user);
  const original=(await pool.query("SELECT amount_paid,grand_total FROM sales WHERE id=$1",[sale.id])).rows[0];assert.equal(Number(original.amount_paid),5);assert.equal(Number(original.grand_total),30);
  await assert.rejects(collectDue(sale.id,{...collect,idempotency_key:randomUUID(),amount:"1"},user),/settled/);
  await assert.rejects(checkoutSale({...request,idempotency_key:randomUUID(),customer_id:null},user),/registered customer/);
  const mixed=await checkoutSale({...request,idempotency_key:randomUUID(),items:[{...request.items[0]!,quantity:"1"}]},user);
  const mixedItem=(await pool.query("SELECT i.id,a.id AS allocation_id FROM sale_items i JOIN sale_item_allocations a ON a.sale_item_id=i.id WHERE i.sale_id=$1",[mixed.id])).rows[0];
  const mixedReturn=await postSaleReturn(mixed.id,{idempotency_key:randomUUID(),reason:"Returned",settlement_method:"CUSTOMER_CREDIT",items:[{sale_item_id:mixedItem.id,disposition:"RESTOCK",allocations:[{allocation_id:mixedItem.allocation_id,base_quantity:"1"}]}]},user);
  const mixedAmounts=(await pool.query("SELECT due_reduction,credit_amount,refund_amount FROM pos_sale_returns WHERE id=$1",[mixedReturn.id])).rows[0];assert.equal(Number(mixedAmounts.due_reduction),5);assert.equal(Number(mixedAmounts.credit_amount),5);assert.equal(Number(mixedAmounts.refund_amount),0);
  assert.equal(Number((await pool.query("SELECT available_credit FROM customer_credit_balances WHERE customer_id=$1",[customer])).rows[0].available_credit),5);
  const creditSale=()=>({idempotency_key:randomUUID(),location_id:location,customer_id:customer,credit_amount:"5",items:[{product_variant_id:quantityVariant,unit_id:unit,quantity:"1",expected_unit_price:"10"}],payments:[{method:"CASH" as const,amount:"5"}]});
  const uses=await Promise.allSettled([checkoutSale(creditSale(),user),checkoutSale(creditSale(),user)]);
  assert.equal(uses.filter(v=>v.status==="fulfilled").length,1);assert.equal(uses.filter(v=>v.status==="rejected").length,1);
  assert.equal(Number((await pool.query("SELECT available_credit FROM customer_credit_balances WHERE customer_id=$1",[customer])).rows[0].available_credit),0);
});

test("due payment correction restores balance once and blocks returned invoices", {skip: !enabled}, async () => {
  const {checkoutSale}=await import("../src/services/sales-checkout.service.js");const {collectDue,reverseDuePayment}=await import("../src/services/sales-due.service.js");
  const customer=(await pool.query("INSERT INTO customers(full_name) VALUES('Correction customer') RETURNING id")).rows[0].id;
  const sale=await checkoutSale({idempotency_key:randomUUID(),location_id:location,customer_id:customer,allow_due:true,items:[{product_variant_id:quantityVariant,unit_id:unit,quantity:"1",expected_unit_price:"10"}],payments:[]},user);
  const payment=await collectDue(sale.id,{idempotency_key:randomUUID(),method:"CASH",amount:"5"},user);
  const correction={idempotency_key:randomUUID(),reason:"Wrong amount recorded"};
  const reversal=await reverseDuePayment(sale.id,payment.id,correction,user);assert.equal((await reverseDuePayment(sale.id,payment.id,correction,user)).id,reversal.id);
  await assert.rejects(reverseDuePayment(sale.id,payment.id,{...correction,idempotency_key:randomUUID()},user),/already been reversed/);
  await collectDue(sale.id,{idempotency_key:randomUUID(),method:"CASH",amount:"10"},user);
  const count=(await pool.query("SELECT count(*)::int AS count FROM sale_due_payment_reversals WHERE payment_id=$1",[payment.id])).rows[0].count;assert.equal(count,1);
});

test("return policy blocks invoices past the configured window", {skip: !enabled}, async () => {
  const {postSaleReturn}=await import("../src/services/sales-return.service.js");
  const id=randomUUID(),customer=(await pool.query("INSERT INTO customers(full_name) VALUES('Policy customer') RETURNING id")).rows[0].id;
  await pool.query("INSERT INTO sales(id,invoice_number,location_id,customer_id,status,created_by,posted_by,posted_at,sale_date) VALUES($1,$2,$3,$4,'POSTED',$5,$5,NOW()-interval '9 days',NOW()-interval '9 days')",[id,`POLICY-${id}`,location,customer,user]);
  const input={idempotency_key:randomUUID(),reason:"Return",settlement_method:"CUSTOMER_CREDIT" as const,items:[{sale_item_id:randomUUID(),disposition:"RESTOCK" as const,allocations:[{allocation_id:randomUUID(),base_quantity:"1"}]}]};
  await assert.rejects(postSaleReturn(id,input,user),/return window.*expired/);
  await pool.query("UPDATE pos_settings SET return_window_days=10 WHERE singleton");
  await assert.rejects(postSaleReturn(id,input,user),/does not belong/);
  await pool.query("UPDATE pos_settings SET return_window_days=7 WHERE singleton");
});

test("catalog reset seeds 1,000 medicines atomically and preserves unrelated data", {skip: !enabled, timeout: 180000}, async () => {
  const {resetCatalogAndSeed}=await import("../src/services/catalog-starter-reset.service.js");
  const source=JSON.parse(await readFile(new URL("../../../data/medicine-source/starter-1000.json",import.meta.url),"utf8"));
  await pool.query("INSERT INTO pharmacies(owner_user_id,pharmacy_name,business_phone,address_line_1,upazila,district,division) VALUES ($1,'Test Pharmacy','000','Test','Test','Test','Test')",[user]);
  const client=await pool.connect();
  try {
    await client.query("BEGIN");
    const result=await resetCatalogAndSeed(client,source.records);
    assert.equal(result.products,1000);
    assert.equal(Number((await client.query("SELECT count(*) FROM products")).rows[0].count),1000);
    assert.equal(Number((await client.query("SELECT count(*) FROM medicines")).rows[0].count),1000);
    assert.equal(Number((await client.query("SELECT count(*) FROM stock_movements")).rows[0].count),0);
    assert.equal(Number((await client.query("SELECT count(*) FROM inventory_locations WHERE id=ANY($1::uuid[])",[[location,destination]])).rows[0].count),2);
    const {applyCombinedProductUpdate}=await import("../src/routes/product-combined-update.routes.js");
    const row=(await client.query(`SELECT p.id AS product_id,p.name,p.category_id,p.brand_id,v.id AS variant_id,v.sku_code,v.base_unit_id,m.generic_name_id,m.strength_id,m.dosage_form_id,m.manufacturer_id,m.category_id AS medicine_category_id,b.barcode_value FROM products p JOIN product_variants v ON v.product_id=p.id JOIN medicines m ON m.product_variant_id=v.id JOIN product_barcodes b ON b.product_variant_id=v.id ORDER BY p.name LIMIT 1`)).rows[0];
    const newStrength=(await client.query("INSERT INTO medicine_strengths(name) VALUES ('integration updated strength') RETURNING id")).rows[0].id;
    const change={product:{name:row.name,category_id:row.category_id,brand_id:row.brand_id,description:null},variants:[{id:row.variant_id,original_unit_ids:[row.base_unit_id],units:[{unit_id:row.base_unit_id,conversion_factor:1,is_purchase_unit:true,is_sale_unit:true}],original_attribute_ids:[],attributes:[],update_name:false,medicine:{generic_name_id:row.generic_name_id,strength_id:newStrength,dosage_form_id:row.dosage_form_id,manufacturer_id:row.manufacturer_id,category_id:row.medicine_category_id}}]};
    await applyCombinedProductUpdate(client,row.product_id,change,user);
    const updated=(await client.query(`SELECT p.name,v.id,v.variant_name,v.sku_code,v.base_unit_id,m.strength_id,b.barcode_value FROM products p JOIN product_variants v ON v.product_id=p.id JOIN medicines m ON m.product_variant_id=v.id JOIN product_barcodes b ON b.product_variant_id=v.id WHERE p.id=$1`,[row.product_id])).rows[0];
    assert.equal(updated.id,row.variant_id);assert.equal(updated.base_unit_id,row.base_unit_id);assert.equal(updated.barcode_value,row.barcode_value);assert.equal(updated.strength_id,newStrength);assert.match(updated.variant_name,/integration updated strength/);assert.notEqual(updated.sku_code,row.sku_code);assert.match(updated.name,/integration updated strength/);
    await client.query("SAVEPOINT invalid_medicine");
    await assert.rejects(applyCombinedProductUpdate(client,row.product_id,{...change,product:{...change.product,name:"Must roll back"},variants:[{...change.variants[0]!,medicine:{...change.variants[0]!.medicine,strength_id:randomUUID()}}]},user));
    await client.query("ROLLBACK TO SAVEPOINT invalid_medicine");
    assert.equal((await client.query("SELECT name FROM products WHERE id=$1",[row.product_id])).rows[0].name,updated.name);
    const newBrand=(await client.query("INSERT INTO brands(name,product_type) VALUES ('Integration medicine brand','MEDICINE') RETURNING id")).rows[0].id;
    await applyCombinedProductUpdate(client,row.product_id,{product:{name:updated.name,category_id:row.category_id,brand_id:newBrand,description:null},variants:[]},user);
    const rebranded=(await client.query("SELECT p.name,v.sku_code,m.brand_name FROM products p JOIN product_variants v ON v.product_id=p.id JOIN medicines m ON m.product_variant_id=v.id WHERE p.id=$1",[row.product_id])).rows[0];
    assert.match(rebranded.sku_code,/^INTEGRATION-MEDICINE-BRAND-/);assert.match(rebranded.name,/^Integration medicine brand /);assert.equal(rebranded.brand_name,"Integration medicine brand");
    const {importMedicineReference}=await import("../src/services/medicine-reference-import.service.js");
    const {importReferenceCatalog}=await import("../src/services/medicine-reference-catalog.service.js");
    const raw=JSON.parse(await readFile(new URL("../../../data/medicine-source/dgda-allopathic.json",import.meta.url),"utf8"));
    assert.equal(await importMedicineReference(client,"test-source",raw),33086);
    const imported=await importReferenceCatalog(client,"test-source",40000);
    assert.equal(imported.linked,999);assert.equal(imported.created,32087);assert.equal(imported.remaining,0);
    assert.equal(Number((await client.query("SELECT count(*) FROM medicine_reference_library WHERE product_variant_id IS NOT NULL")).rows[0].count),33086);
    assert.equal(Number((await client.query("SELECT count(*) FROM products")).rows[0].count),33087);
    assert.equal(Number((await client.query("SELECT count(*) FROM stock_movements")).rows[0].count),0);
    const rerun=await importReferenceCatalog(client,"test-source",40000);assert.equal(rerun.created,0);
  } finally {await client.query("ROLLBACK");client.release();}
  assert.equal((await pool.query("SELECT name FROM products WHERE id=$1",[product])).rows[0].name,"Test");
});
