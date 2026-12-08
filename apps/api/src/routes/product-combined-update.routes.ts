import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.middleware.js";
import { requirePermission } from "../middleware/require-permission.js";
import { withTransaction } from "../utils/with-transaction.js";
import { updateProductInTransaction, updatedMedicineSku } from "../repositories/product.repository.js";
import { validateValue } from "../services/product-variant-attribute-value.service.js";
import { updatedGeneralSku } from "../utils/sku.js";
import { createAuditLog } from "../services/audit-log.service.js";
import { checkPermission } from "../services/rbac.service.js";
import { setBaseSellingPrice } from "../services/product-selling-price.service.js";
import type { PoolClient } from "pg";

const uuid=z.string().uuid();
const unit=z.object({unit_id:uuid,conversion_factor:z.number().finite().positive().max(999999999999).refine(n=>Number(n.toFixed(8))===n),is_purchase_unit:z.boolean(),is_sale_unit:z.boolean()}).strict().refine(v=>v.is_purchase_unit||v.is_sale_unit);
const attribute=z.object({id:uuid,value:z.string().trim().min(1).max(500),use_in_name:z.boolean()}).strict();
const medicine=z.object({generic_name_id:uuid.nullable(),strength_id:uuid,dosage_form_id:uuid,manufacturer_id:uuid.nullable(),category_id:uuid.nullable()}).strict();
const sellingPrice=z.string().regex(/^(?:0|[1-9]\d{0,27})(?:\.\d{1,12})?$/).refine(value=>/[1-9]/.test(value));
const schema=z.object({product:z.object({name:z.string().trim().min(1).max(200),category_id:uuid,brand_id:uuid.nullable(),description:z.string().trim().max(1000).nullable()}).strict(),variants:z.array(z.object({id:uuid,base_unit_id:uuid.optional(),original_base_unit_id:uuid.nullable().optional(),selling_price_per_base_unit:sellingPrice.nullable().optional(),original_unit_ids:z.array(uuid),units:z.array(unit),original_attribute_ids:z.array(uuid),attributes:z.array(attribute),update_name:z.boolean(),medicine:medicine.optional()}).strict()).max(100)}).strict();
const router=Router();
router.put("/:id/complete",authenticate,requirePermission("product.update"),async(req,res)=>{
  const id=uuid.safeParse(req.params.id);const parsed=schema.safeParse(req.body);
  if(!id.success||!parsed.success){res.status(400).json({success:false,message:"Invalid product data.",errors:parsed.success?[]:parsed.error.issues});return;}
  try{
    if(parsed.data.variants.length){const [unitAccess,attributeAccess]=await Promise.all([checkPermission(req.authUser!.id,"product.unit.manage"),checkPermission(req.authUser!.id,"product.attribute.manage")]);if(!unitAccess.allowed||!attributeAccess.allowed){res.status(403).json({success:false,message:"You need permission to manage product units and attributes."});return;}}
    await withTransaction(client=>applyCombinedProductUpdate(client,id.data,parsed.data,req.authUser!.id));
    res.json({success:true,message:"Product changes saved."});
  }catch(error){const e=error as {code?:string;message?:string};if(e.code==="23503"){res.status(409).json({success:false,message:"A unit is referenced by existing transactions and cannot be removed."});return;}if(e.code==="23505"){res.status(409).json({success:false,message:"A product or SKU already exists with these values."});return;}const messages:Record<string,string>={PRODUCT_DEPARTMENT_TYPE_MISMATCH:"Medicines must use the Pharmacy department.",PRODUCT_CATEGORY_TYPE_MISMATCH:"The selected category does not support this product type.",PRODUCT_BRAND_TYPE_MISMATCH:"The selected brand is not available for this product type."};console.error("Combined product update error:",error);res.status(400).json({success:false,message:messages[e.message??""]||e.message||"Unable to save product changes."});}
});

export async function applyCombinedProductUpdate(client:PoolClient, productId:string, data:z.infer<typeof schema>, userId:string) {
      const previous=await client.query<{brand_id:string|null;name:string;brand_name:string|null}>("SELECT p.brand_id,p.name,b.name AS brand_name FROM products p LEFT JOIN brands b ON b.id=p.brand_id WHERE p.id=$1 AND p.deleted_at IS NULL FOR UPDATE OF p",[productId]);
      const originalMedicine=await client.query<{strength:string;form:string}>(`SELECT s.name AS strength,f.name AS form FROM product_variants v JOIN medicines m ON m.product_variant_id=v.id JOIN medicine_strengths s ON s.id=m.strength_id JOIN dosage_forms f ON f.id=m.dosage_form_id WHERE v.product_id=$1 AND v.deleted_at IS NULL`,[productId]);
      const brandChanged=previous.rows[0]?.brand_id!==data.product.brand_id;
      await updateProductInTransaction(client,productId,data.product);
      const seen=new Set<string>();
      for(const change of [...data.variants].sort((a,b)=>a.id.localeCompare(b.id))){
        if(seen.has(change.id))throw Error("Duplicate variant.");seen.add(change.id);
        const result=await client.query<{base_unit_id:string|null;variant_name:string;sku_code:string;is_medicine:boolean}>(`SELECT v.base_unit_id,v.variant_name,v.sku_code,EXISTS(SELECT 1 FROM medicines m WHERE m.product_variant_id=v.id) AS is_medicine FROM product_variants v WHERE v.id=$1 AND v.product_id=$2 AND v.deleted_at IS NULL FOR UPDATE`,[change.id,productId]);
        const variant=result.rows[0];if(!variant)throw Error("Variant not found.");
        const unitIds=change.units.map(u=>u.unit_id);const attrIds=change.attributes.map(a=>a.id);
        if(new Set(unitIds).size!==unitIds.length||new Set(attrIds).size!==attrIds.length)throw Error("Duplicate unit or attribute.");
        const oldUnits=await client.query<{unit_id:string}>("SELECT unit_id FROM product_variant_units WHERE product_variant_id=$1 FOR UPDATE",[change.id]);
        const oldAttrs=await client.query<{attribute_definition_id:string;is_required:boolean}>("SELECT a.attribute_definition_id,(d.is_required AND d.deleted_at IS NULL) AS is_required FROM product_variant_attribute_values a JOIN product_attribute_definitions d ON d.id=a.attribute_definition_id WHERE a.product_variant_id=$1 FOR UPDATE OF a",[change.id]);
        if(oldUnits.rows.length!==change.original_unit_ids.length||oldUnits.rows.some(x=>!change.original_unit_ids.includes(x.unit_id))||oldAttrs.rows.length!==change.original_attribute_ids.length||oldAttrs.rows.some(x=>!change.original_attribute_ids.includes(x.attribute_definition_id)))throw Error("Product units or attributes changed elsewhere. Reload and try again.");
        if(change.original_base_unit_id!==undefined&&change.original_base_unit_id!==variant.base_unit_id)throw Error("The base unit changed elsewhere. Reload and try again.");
        const baseUnitId=change.base_unit_id??variant.base_unit_id;
        if(baseUnitId&&!unitIds.includes(baseUnitId))throw Error("The base unit must be included in the configured units.");
        if(change.units.some(u=>u.unit_id===baseUnitId&&u.conversion_factor!==1))throw Error("The base unit conversion must remain 1.");
        if(baseUnitId!==variant.base_unit_id){
          const used=await client.query<{used:boolean}>(`SELECT EXISTS(SELECT 1 FROM inventory_balances WHERE product_variant_id=$1 AND (on_hand_quantity<>0 OR reserved_quantity<>0)) OR EXISTS(SELECT 1 FROM stock_movements WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM purchase_items WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM purchase_return_items WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM sale_items WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM sales_return_items WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM inventory_adjustment_items WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM stock_transfer_items WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM stock_count_items WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM serial_stock_count_variants WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM inventory_reorder_levels WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM inventory_batches WHERE product_variant_id=$1) OR EXISTS(SELECT 1 FROM inventory_serials WHERE product_variant_id=$1) AS used`,[change.id]);
          if(used.rows[0]?.used)throw Error("Base unit cannot be changed because this variant has stock, transaction history, or pending inventory records.");
          const newBase=change.units.find(u=>u.unit_id===baseUnitId);if(!newBase)throw Error("Choose a base unit.");
          const valid=await client.query("SELECT id FROM units WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE",[baseUnitId]);if(!valid.rowCount)throw Error("The selected base unit is inactive or unavailable.");
          await client.query(`INSERT INTO product_variant_units(product_variant_id,unit_id,conversion_factor,is_purchase_unit,is_sale_unit) VALUES($1,$2,1,$3,$4) ON CONFLICT(product_variant_id,unit_id) DO UPDATE SET conversion_factor=1,is_purchase_unit=EXCLUDED.is_purchase_unit,is_sale_unit=EXCLUDED.is_sale_unit,updated_at=NOW()`,[change.id,baseUnitId,newBase.is_purchase_unit,newBase.is_sale_unit]);
          await client.query("UPDATE product_variants SET base_unit_id=$2,updated_at=NOW() WHERE id=$1",[change.id,baseUnitId]);
          const oldPrice=await client.query("DELETE FROM product_variant_selling_prices WHERE product_variant_id=$1 RETURNING base_unit_id,price_per_base_unit::text",[change.id]);
          if(oldPrice.rowCount)await createAuditLog(client,{tableName:"product_variant_selling_prices",recordId:change.id,action:"DELETE",performedBy:userId,oldValues:oldPrice.rows[0],newValues:{reason:"Base unit changed"}});
          await createAuditLog(client,{tableName:"product_variants",recordId:change.id,action:"UPDATE",performedBy:userId,oldValues:{base_unit_id:variant.base_unit_id},newValues:{base_unit_id:baseUnitId}});
        }
        if(change.selling_price_per_base_unit!==undefined){
          if(!baseUnitId)throw Error("Choose a base unit before setting a selling price.");
          if(change.selling_price_per_base_unit===null){const previousPrice=await client.query("DELETE FROM product_variant_selling_prices WHERE product_variant_id=$1 RETURNING base_unit_id,price_per_base_unit::text",[change.id]);if(previousPrice.rowCount)await createAuditLog(client,{tableName:"product_variant_selling_prices",recordId:change.id,action:"DELETE",performedBy:userId,oldValues:previousPrice.rows[0]});}
          else await setBaseSellingPrice(client,change.id,baseUnitId,change.selling_price_per_base_unit,userId,"manual");
        }
        if(oldAttrs.rows.some(a=>a.is_required&&!attrIds.includes(a.attribute_definition_id)))throw Error("A required attribute cannot be removed.");
        const definitions=await client.query<{id:string;data_type:"TEXT"|"NUMBER"|"BOOLEAN"|"DATE";unit_label:string|null}>(`SELECT d.id,d.data_type,d.unit_label FROM product_attribute_definitions d JOIN products p ON p.id=$1 WHERE d.id=ANY($2::uuid[]) AND (d.deleted_at IS NULL OR EXISTS (SELECT 1 FROM product_variant_attribute_values existing WHERE existing.product_variant_id=$3 AND existing.attribute_definition_id=d.id)) AND (d.category_id IS NULL OR d.category_id=p.category_id)`,[productId,attrIds,change.id]);
        const map=new Map(definitions.rows.map(d=>[d.id,d]));if(map.size!==attrIds.length)throw Error("An attribute is unavailable for this category.");
        if(variant.is_medicine && change.update_name)throw Error("Medicine variant names cannot be updated here.");
        await client.query("DELETE FROM product_variant_units WHERE product_variant_id=$1 AND NOT(unit_id=ANY($2::uuid[]))",[change.id,unitIds]);
        for(const u of change.units){const valid=await client.query("SELECT id FROM units WHERE id=$1 AND is_active AND deleted_at IS NULL FOR SHARE",[u.unit_id]);if(!valid.rowCount)throw Error("A unit is inactive or unavailable.");await client.query(`INSERT INTO product_variant_units(product_variant_id,unit_id,conversion_factor,is_purchase_unit,is_sale_unit) VALUES($1,$2,$3,$4,$5) ON CONFLICT(product_variant_id,unit_id) DO UPDATE SET conversion_factor=EXCLUDED.conversion_factor,is_purchase_unit=EXCLUDED.is_purchase_unit,is_sale_unit=EXCLUDED.is_sale_unit,updated_at=NOW()`,[change.id,u.unit_id,u.conversion_factor,u.is_purchase_unit,u.is_sale_unit]);}
        await client.query("DELETE FROM product_variant_attribute_values WHERE product_variant_id=$1 AND NOT(attribute_definition_id=ANY($2::uuid[]))",[change.id,attrIds]);
        for(const a of change.attributes){const d=map.get(a.id)!;validateValue(d.data_type,a.value);await client.query(`INSERT INTO product_variant_attribute_values(product_variant_id,attribute_definition_id,value_text) VALUES($1,$2,$3) ON CONFLICT(product_variant_id,attribute_definition_id) DO UPDATE SET value_text=EXCLUDED.value_text,updated_at=NOW()`,[change.id,a.id,a.value]);}
        let name=change.update_name?(change.attributes.filter(a=>a.use_in_name).map(a=>{const d=map.get(a.id)!;return d.unit_label?`${a.value} ${d.unit_label}`:a.value;}).join(" ").trim()||"Standard"):variant.variant_name;
        if(change.medicine){
          if(!variant.is_medicine)throw Error("Medicine details do not belong to this variant.");
          const current=await client.query("SELECT id,generic_name_id,strength_id,dosage_form_id,manufacturer_id,category_id FROM medicines WHERE product_variant_id=$1 FOR UPDATE",[change.id]);
          const old=current.rows[0];if(!old)throw Error("Medicine not found.");
          const fields=[['generic_names','generic_name_id'],['medicine_strengths','strength_id'],['dosage_forms','dosage_form_id'],['manufacturers','manufacturer_id'],['medicine_categories','category_id']] as const;
          const labels:Record<string,string>={};
          for(const [table,field] of fields){const value=change.medicine[field];if(!value)continue;const found=await client.query<{name:string}>(`SELECT name FROM ${table} WHERE id=$1 AND (is_active AND deleted_at IS NULL OR id=$2)`,[value,old[field]]);if(!found.rows[0])throw Error(`The selected ${field.replaceAll('_',' ')} is unavailable.`);labels[field]=found.rows[0].name;}
          await client.query("UPDATE medicines SET generic_name_id=$2,strength_id=$3,dosage_form_id=$4,manufacturer_id=$5,category_id=$6,updated_at=NOW() WHERE id=$1",[old.id,change.medicine.generic_name_id,change.medicine.strength_id,change.medicine.dosage_form_id,change.medicine.manufacturer_id,change.medicine.category_id]);
          name=`${labels.strength_id} ${labels.dosage_form_id}`.trim();
          await createAuditLog(client,{tableName:"medicines",recordId:old.id,action:"UPDATE",performedBy:userId,oldValues:old,newValues:change.medicine});
        }
        const sku=!variant.is_medicine&&name!==variant.variant_name?await updatedGeneralSku(client,data.product.name,name,variant.sku_code):variant.sku_code;
        await client.query("UPDATE product_variants SET variant_name=$2,sku_code=$3,updated_at=NOW() WHERE id=$1",[change.id,name,sku]);
        await createAuditLog(client,{tableName:"product_variants",recordId:change.id,action:"UPDATE",performedBy:userId,oldValues:{variant_name:variant.variant_name,sku_code:variant.sku_code},newValues:{variant_name:name,sku_code:sku,units:change.units,attributes:change.attributes}});
      }
      if(brandChanged||data.variants.some(v=>v.medicine)){
        const rows=await client.query<{id:string;sku_code:string;brand_name:string;strength:string;form:string}>(`SELECT v.id,v.sku_code,b.name AS brand_name,s.name AS strength,f.name AS form FROM product_variants v JOIN medicines m ON m.product_variant_id=v.id JOIN products p ON p.id=v.product_id JOIN brands b ON b.id=p.brand_id JOIN medicine_strengths s ON s.id=m.strength_id JOIN dosage_forms f ON f.id=m.dosage_form_id WHERE v.product_id=$1 AND v.deleted_at IS NULL ORDER BY v.id FOR UPDATE OF v`,[productId]);
        for(const row of rows.rows){if(!brandChanged&&!data.variants.some(v=>v.id===row.id&&v.medicine))continue;const sku=await updatedMedicineSku(client,row.brand_name,row.strength,row.form,row.sku_code);if(sku!==row.sku_code){await client.query("UPDATE product_variants SET sku_code=$2,updated_at=NOW() WHERE id=$1",[row.id,sku]);await createAuditLog(client,{tableName:"product_variants",recordId:row.id,action:"UPDATE",performedBy:userId,oldValues:{sku_code:row.sku_code},newValues:{sku_code:sku}});}}
        const old=previous.rows[0];const original=originalMedicine.rows[0];
        if(rows.rows.length===1&&originalMedicine.rows.length===1&&old?.brand_name&&original&&data.product.name===old.name&&old.name===[old.brand_name,original.strength,original.form].join(" ").replace(/\s+/g," ").trim()){
          const current=rows.rows[0]!;const name=[current.brand_name,current.strength,current.form].join(" ").replace(/\s+/g," ").trim();
          if(name!==old.name){await client.query("UPDATE products SET name=$2,updated_at=NOW() WHERE id=$1",[productId,name]);await createAuditLog(client,{tableName:"products",recordId:productId,action:"UPDATE",performedBy:userId,oldValues:{name:old.name},newValues:{name}});}
        }
      }
}
export default router;
