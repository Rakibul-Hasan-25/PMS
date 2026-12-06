import { Router } from "express";
import { z } from "zod";
import { authenticate } from "../middleware/auth.middleware.js";
import { requirePermission } from "../middleware/require-permission.js";
import { withTransaction } from "../utils/with-transaction.js";
import { validateValue } from "../services/product-variant-attribute-value.service.js";
import { createAuditLog } from "../services/audit-log.service.js";
import { updatedGeneralSku } from "../utils/sku.js";

import {
  listProductVariantAttributeValuesController,
  saveProductVariantAttributeValueController,
  deleteProductVariantAttributeValueController,
} from "../controllers/product-variant-attribute-value.controller.js";

const router = Router();

const editSchema = z.object({ original_attribute_ids:z.array(z.string().uuid()).max(100), update_name:z.boolean().default(true), attributes: z.array(z.object({ id: z.string().uuid(), value: z.string().trim().min(1).max(500), use_in_name: z.boolean() }).strict()).max(100) }).strict().refine(data => new Set(data.attributes.map(a => a.id)).size === data.attributes.length && new Set(data.original_attribute_ids).size === data.original_attribute_ids.length, "Attributes must be unique.");
router.put("/variants/:variantId", authenticate, requirePermission("product.update"), async (req, res) => {
  const id = z.string().uuid().safeParse(req.params.variantId);
  const input = editSchema.safeParse(req.body);
  if (!id.success || !input.success) { res.status(400).json({success:false,message:"Invalid variant or attribute values."}); return; }
  try {
    const result = await withTransaction(async client => {
      const variant = await client.query<{variant_name:string;sku_code:string;product_name:string}>(`SELECT v.variant_name,v.sku_code,p.name AS product_name FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=$1 AND v.deleted_at IS NULL AND p.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM medicines m WHERE m.product_variant_id=v.id) FOR UPDATE OF p,v`,[id.data]);
      if (!variant.rowCount) throw new Error("VARIANT_UNAVAILABLE");
      const existing = await client.query<{attribute_definition_id:string;is_required:boolean}>("SELECT a.attribute_definition_id,(d.is_required AND d.deleted_at IS NULL) AS is_required FROM product_variant_attribute_values a JOIN product_attribute_definitions d ON d.id=a.attribute_definition_id WHERE a.product_variant_id=$1", [id.data]);
      if(existing.rows.length !== input.data.original_attribute_ids.length || existing.rows.some(a=>!input.data.original_attribute_ids.includes(a.attribute_definition_id))) throw new Error("ATTRIBUTES_CHANGED");
      const definitions = await client.query<{id:string;data_type:"TEXT"|"NUMBER"|"BOOLEAN"|"DATE";unit_label:string|null}>(`SELECT d.id,d.data_type,d.unit_label FROM product_attribute_definitions d JOIN product_variants v ON v.id=$1 JOIN products p ON p.id=v.product_id WHERE d.id=ANY($2::uuid[]) AND (d.deleted_at IS NULL OR EXISTS (SELECT 1 FROM product_variant_attribute_values existing WHERE existing.product_variant_id=$1 AND existing.attribute_definition_id=d.id)) AND (d.category_id IS NULL OR d.category_id=p.category_id)`,[id.data,input.data.attributes.map(a=>a.id)]);
      const map = new Map(definitions.rows.map(d=>[d.id,d]));
      if (map.size !== input.data.attributes.length) throw new Error("ATTRIBUTES_CHANGED");
      if (existing.rows.some(a=>a.is_required && !input.data.attributes.some(item=>item.id===a.attribute_definition_id))) throw new Error("ATTRIBUTE_REQUIRED");
      await client.query("DELETE FROM product_variant_attribute_values WHERE product_variant_id=$1 AND NOT (attribute_definition_id=ANY($2::uuid[]))",[id.data,input.data.attributes.map(a=>a.id)]);
      for (const attribute of input.data.attributes) { const d=map.get(attribute.id)!; validateValue(d.data_type,attribute.value); await client.query("INSERT INTO product_variant_attribute_values(product_variant_id,attribute_definition_id,value_text) VALUES($1,$2,$3) ON CONFLICT(product_variant_id,attribute_definition_id) DO UPDATE SET value_text=EXCLUDED.value_text,updated_at=NOW()",[id.data,attribute.id,attribute.value]); }
      const name=input.data.update_name ? input.data.attributes.filter(a=>a.use_in_name).map(a=>{const d=map.get(a.id)!;return d.unit_label?`${a.value} ${d.unit_label}`:a.value;}).join(" ").trim() || "Standard" : variant.rows[0]!.variant_name;
      const old=variant.rows[0]!;
      const sku = name === old.variant_name ? old.sku_code : await updatedGeneralSku(client,old.product_name,name,old.sku_code);
      await client.query("UPDATE product_variants SET variant_name=$2,sku_code=$3,updated_at=NOW() WHERE id=$1",[id.data,name,sku]);
      await createAuditLog(client,{tableName:"product_variants",recordId:id.data,action:"UPDATE",performedBy:req.authUser!.id,oldValues:{variant_name:old.variant_name,sku_code:old.sku_code},newValues:{variant_name:name,sku_code:sku,attributes:input.data.attributes}});
      return {variant_name:name,sku_code:sku};
    });
    res.json({success:true,data:result});
  } catch (error) { const message=error instanceof Error?error.message:""; if ((error as {code?:string})?.code === "23505") {res.status(409).json({success:false,message:"The updated SKU already exists. No changes were saved."});return;} if (["VARIANT_UNAVAILABLE","ATTRIBUTES_CHANGED","ATTRIBUTE_REQUIRED","SKU_GENERATION_FAILED","INVALID_ATTRIBUTE_NUMBER","INVALID_ATTRIBUTE_BOOLEAN","INVALID_ATTRIBUTE_DATE"].includes(message)) { res.status(400).json({success:false,message:message === "ATTRIBUTES_CHANGED" ? "Attributes changed. Reload the product and try again." : message === "ATTRIBUTE_REQUIRED" ? "A required attribute cannot be removed." : message === "VARIANT_UNAVAILABLE" ? "Variant not found or medicine details require a separate editor." : message === "SKU_GENERATION_FAILED" ? "The name cannot be used to generate an SKU." : "An attribute value has an invalid format."}); return; } console.error("Variant edit error:",error); res.status(500).json({success:false,message:"Unable to update variant."}); }
});

router.get(
  "/variants/:variantId",
  listProductVariantAttributeValuesController
);

router.put(
  "/variants/:variantId/:attributeDefinitionId",
  saveProductVariantAttributeValueController
);

router.delete(
  "/variants/:variantId/:attributeDefinitionId",
  deleteProductVariantAttributeValueController
);

export default router;
