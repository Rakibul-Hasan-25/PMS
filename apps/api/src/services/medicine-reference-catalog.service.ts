import { randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { medicineSkuPrefix } from "../repositories/product.repository.js";

type Reference = {id:string;source_row:number;registration_number:string|null;brand_name:string|null;generic_name:string|null;strength:string|null;dosage_form:string|null;manufacturer:string|null;product_id:string|null};
const normalized=(s:string|null|undefined)=>(s??"").trim().replace(/\s+/g," ");
const key=(...s:Array<string|null|undefined>)=>s.map(x=>normalized(x).toLowerCase()).join("\u0000");
const internalBarcode=(prefix:string)=>{const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";return `${prefix}-${[...randomBytes(12)].map(n=>alphabet[n%alphabet.length]).join("")}`;};

/** Import source rows as individual products; never changes stock or existing products. */
export async function importReferenceCatalog(client:PoolClient, sourceKey:string, limit=500) {
  const list=(await client.query<Reference>("SELECT id,source_row,registration_number,brand_name,generic_name,strength,dosage_form,manufacturer,product_id FROM medicine_reference_library WHERE source_key=$1 ORDER BY source_row",[sourceKey])).rows;
  const pharmacy=await client.query<{category_id:string;prefix:string}>(`SELECT c.id AS category_id,regexp_replace(upper(COALESCE(NULLIF(trim(ph.pharmacy_name),''),ph.legal_business_name)),'[^A-Z0-9]','','g') AS prefix FROM product_categories c JOIN departments d ON d.id=c.department_id CROSS JOIN pharmacies ph WHERE lower(trim(d.name))='pharmacy' AND lower(trim(c.name))='medicines' AND c.deleted_at IS NULL AND c.is_active AND c.product_type IN ('MEDICINE','BOTH') LIMIT 1`);
  if(!pharmacy.rows[0]?.prefix)throw Error("An active Pharmacy / Medicines category and registered pharmacy are required.");
  const categoryId=pharmacy.rows[0].category_id,prefix=pharmacy.rows[0].prefix.slice(0,4);
  const units=await client.query<{code:string;id:string}>("SELECT code,id FROM units WHERE code=ANY($1::text[]) AND is_active AND deleted_at IS NULL",[["TAB","CAP","PCS"]]);
  const unitMap=new Map(units.rows.map(x=>[x.code,x.id]));if(unitMap.size!==3)throw Error("Active Tablet, Capsule and Piece units are required.");
  const masterFields=[['brands','brand_name'],['generic_names','generic_name'],['medicine_strengths','strength'],['dosage_forms','dosage_form'],['manufacturers','manufacturer']] as const;
  const maps=new Map<string,Map<string,string>>();
  for(const [table,field] of masterFields){
    const names=[...new Set(list.map(r=>normalized(r[field])||(field==='brand_name'?'Brand not provided':'')).filter(Boolean))];
    await client.query(`INSERT INTO ${table}(name${table==='brands'?',product_type':''}) SELECT DISTINCT ON(lower(x.name)) x.name${table==='brands'?",'MEDICINE'":''} FROM jsonb_array_elements_text($1::jsonb) AS x(name) ORDER BY lower(x.name),x.name ON CONFLICT DO NOTHING`,[JSON.stringify(names)]);
    const all=await client.query<{id:string;name:string}>(`SELECT id,name FROM ${table} WHERE deleted_at IS NULL`);
    maps.set(table,new Map(all.rows.map(r=>[normalized(r.name).toLowerCase(),r.id])));
  }
  // Brands already used for general products remain valid for both types.
  await client.query(`UPDATE brands SET product_type='BOTH',updated_at=NOW() WHERE product_type='GENERAL' AND deleted_at IS NULL AND lower(name)=ANY($1::text[])`,[[...new Set(list.map(r=>normalized(r.brand_name).toLowerCase()).filter(Boolean))]]);
  const existing=(await client.query<{product_id:string;variant_id:string;registration:string;brand:string;generic:string;strength:string;form:string;manufacturer:string|null}>(`SELECT p.id product_id,v.id variant_id,substring(p.description FROM '^Source registry number: (.*)\\. Verify details before use\\.$') registration,b.name brand,g.name generic,s.name strength,f.name form,mf.name manufacturer FROM products p JOIN brands b ON b.id=p.brand_id JOIN product_variants v ON v.product_id=p.id JOIN medicines m ON m.product_variant_id=v.id JOIN generic_names g ON g.id=m.generic_name_id JOIN medicine_strengths s ON s.id=m.strength_id JOIN dosage_forms f ON f.id=m.dosage_form_id LEFT JOIN manufacturers mf ON mf.id=m.manufacturer_id WHERE p.deleted_at IS NULL AND p.description LIKE 'Source registry number: %. Verify details before use.'`)).rows;
  const existingBySource=new Map(existing.filter(r=>r.registration).map(r=>[key(r.registration,r.brand,r.generic,r.strength,r.form,r.manufacturer),r]));
  let linked=0;for(const r of list){if(r.product_id)continue;const match=existingBySource.get(key(r.registration_number,r.brand_name,r.generic_name,r.strength,r.dosage_form,r.manufacturer));if(match){await client.query("UPDATE medicine_reference_library SET product_id=$2,product_variant_id=$3 WHERE id=$1 AND product_id IS NULL",[r.id,match.product_id,match.variant_id]);r.product_id=match.product_id;existingBySource.delete(key(r.registration_number,r.brand_name,r.generic_name,r.strength,r.dosage_form,r.manufacturer));linked++;}}
  const pending=list.filter(r=>!r.product_id).slice(0,limit);
  if(!pending.length)return {linked,created:0,remaining:0};
  const existingNames=(await client.query<{brand_id:string;name:string}>("SELECT brand_id,name FROM products WHERE deleted_at IS NULL AND brand_id IS NOT NULL")).rows;
  const names=new Set(existingNames.map(r=>key(r.brand_id,r.name)));
  const entries=pending.map(r=>{
    const brand=normalized(r.brand_name)||"Brand not provided", strength=normalized(r.strength),form=normalized(r.dosage_form),generic=normalized(r.generic_name),manufacturer=normalized(r.manufacturer);
    const lookup=(table:string,name:string)=>{const id=maps.get(table)?.get(name.toLowerCase());if(!id)throw Error(`Missing ${table} master record.`);return id;};
    const brand_id=lookup('brands',brand);let name=`${brand} ${strength} ${form}`.replace(/\s+/g,' ').trim();
    if(name.length>200||names.has(key(brand_id,name)))name=`${brand.slice(0,120)} [source ${r.source_row}]`;
    while(names.has(key(brand_id,name)))name=`${brand.slice(0,100)} [source ${r.source_row} ${randomBytes(3).toString('hex')}]`;
    names.add(key(brand_id,name));const dosage=form.toLowerCase();
    return {library_id:r.id,product_id:randomUUID(),variant_id:randomUUID(),brand_id,brand,name,generic_id:lookup('generic_names',generic),strength_id:lookup('medicine_strengths',strength),form_id:lookup('dosage_forms',form),manufacturer_id:lookup('manufacturers',manufacturer),unit_id:unitMap.get(dosage.includes('tablet')?'TAB':dosage.includes('capsule')?'CAP':'PCS'),variant_name:`${strength} ${form}`.trim(),sku_prefix:medicineSkuPrefix(brand,strength,form),barcode:internalBarcode(prefix),description:`Source registry number: ${r.registration_number??'not provided'}. Verify details before use.`};
  });
  const recordset=`jsonb_to_recordset($1::jsonb) AS x(library_id uuid,product_id uuid,variant_id uuid,brand_id uuid,brand text,name text,generic_id uuid,strength_id uuid,form_id uuid,manufacturer_id uuid,unit_id uuid,variant_name text,sku_prefix text,barcode text,description text)`;
  for(let offset=0;offset<entries.length;offset+=500){
  const json=JSON.stringify(entries.slice(offset,offset+500));
  await client.query(`INSERT INTO products(id,category_id,brand_id,name,description) SELECT x.product_id,$2,x.brand_id,x.name,x.description FROM ${recordset}`,[json,categoryId]);
  await client.query(`INSERT INTO product_variants(id,product_id,variant_name,sku_code,tracking_policy) SELECT x.variant_id,x.product_id,x.variant_name,x.sku_prefix||'-'||nextval('product_variant_sku_seq')::text,'BATCH_EXPIRY' FROM ${recordset}`,[json]);
  await client.query(`INSERT INTO product_variant_units(product_variant_id,unit_id,conversion_factor,is_purchase_unit,is_sale_unit) SELECT x.variant_id,x.unit_id,1,true,true FROM ${recordset}`,[json]);
  await client.query(`UPDATE product_variants v SET base_unit_id=x.unit_id FROM ${recordset} WHERE v.id=x.variant_id`,[json]);
  await client.query(`INSERT INTO product_barcodes(product_variant_id,barcode_value,barcode_type,is_primary) SELECT x.variant_id,x.barcode,'INTERNAL',true FROM ${recordset}`,[json]);
  await client.query(`INSERT INTO medicines(brand_name,generic_name_id,strength_id,dosage_form_id,manufacturer_id,product_variant_id) SELECT x.brand,x.generic_id,x.strength_id,x.form_id,x.manufacturer_id,x.variant_id FROM ${recordset}`,[json]);
  await client.query(`UPDATE medicine_reference_library l SET product_id=x.product_id,product_variant_id=x.variant_id,updated_at=NOW() FROM ${recordset} WHERE l.id=x.library_id`,[json]);
  }
  return {linked,created:entries.length,remaining:pending.length===limit?list.filter(r=>!r.product_id).length-entries.length:0};
}
