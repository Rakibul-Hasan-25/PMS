"use client";

import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getApiErrorMessage } from "@/lib/api/handle-api-error";
import { inventoryGet, inventoryPaths, type InventoryRow } from "@/lib/inventory/api";
import { InventoryProductPicker } from "@/components/inventory/inventory-product-picker";

type Method = "POST" | "PUT";
export type InventoryFormSubmission = { path: string; method: Method; body: Record<string, unknown> };
type Option = { id: string; name: string };
type Unit = { unit_id: string; name?: string; code?: string; conversion_factor?: string | number; is_purchase_unit?: boolean };
type Variant = { id: string; variant_name: string; sku_code: string; tracking_policy: string; units?: Unit[]; is_active?: boolean };
type Line = { key: string; product: string; variant: string; unit: string; batch: string; serial: string; quantity: string; reason: string; direction: string; unitCost: string; sellingPrice: string; discount: string; tax: string; recoverableTax: string; freight: string; otherCost: string; batchNumber: string; expiry: string; manufacture: string; serialNumbers: string };
const newLine = (): Line => ({ key: crypto.randomUUID(), product: "", variant: "", unit: "", batch: "", serial: "", quantity: "1", reason: "", direction: "INCREASE", unitCost: "0", sellingPrice: "", discount: "0", tax: "0", recoverableTax: "", freight: "0", otherCost: "0", batchNumber: "", expiry: "", manufacture: "", serialNumbers: "" });
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
const input = (label: string, value: string, change: (value: string) => void, props: { type?: string; required?: boolean; placeholder?: string; min?: string; step?: string; disabled?: boolean } = {}) => <label className="grid gap-1.5 text-sm font-medium">{label}<Input value={value} onChange={e => change(e.target.value)} {...props} /></label>;
const select = (label: string, value: string, change: (value: string) => void, options: Option[], required = true) => <label className="grid gap-1.5 text-sm font-medium">{label}<select className={selectClass} value={value} onChange={e => change(e.target.value)} required={required}><option value="">Select {label.toLowerCase()}</option>{options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>;
const display = (row: InventoryRow, ...keys: string[]) => keys.map(key => row[key]).find(value => typeof value === "string" && value) as string | undefined;
async function fetchAll(path: string): Promise<InventoryRow[]> {
  const rows: InventoryRow[] = [];
  let page = 1;
  for (;;) {
    const result = await inventoryGet(path, {page, limit: 100});
    if (!Array.isArray(result.data)) throw new Error("The server returned an unexpected list response.");
    rows.push(...result.data);
    if (!result.pagination || page >= result.pagination.totalPages || result.data.length === 0) return rows;
    page += 1;
  }
}

export function InventoryCreateForm({ section, onSubmit, onCancel, busy }: { section: string; onSubmit: (submission: InventoryFormSubmission) => void | Promise<void>; onCancel: () => void; busy: boolean }) {
  const [variants, setVariants] = useState<Record<string, Variant[]>>({});
  const [locations, setLocations] = useState<Option[]>([]);
  const [suppliers, setSuppliers] = useState<Option[]>([]);
  const [batches, setBatches] = useState<InventoryRow[]>([]);
  const [serials, setSerials] = useState<InventoryRow[]>([]);
  const [lookupErrors, setLookupErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [lines, setLines] = useState<Line[]>(() => [newLine()]);
  const [fields, setFields] = useState<Record<string,string>>({ location_type:"STORE_ROOM", action:"MARK_LOST", notes:"", location_id:"", source_location_id:"", destination_location_id:"", name:"", code:"", supplier_id:"", minimum_quantity:"0", target_quantity:"" });
  const [localError, setLocalError] = useState("");
  const [requestKey] = useState(() => crypto.randomUUID());
  const set = (key:string,value:string) => setFields(previous => ({...previous,[key]:value}));
  const patchLine = (key:string, patch:Partial<Line>) => setLines(previous => previous.map(line => line.key === key ? {...line,...patch} : line));

  useEffect(()=>{
    let alive=true;
    const fetchLookups=async()=>{
      const paths = [inventoryPaths.locations,inventoryPaths.suppliers,inventoryPaths.batches,inventoryPaths.serials];
      const needed = [section !== "suppliers", section === "purchases", ["opening","adjustments","transfers","counts"].includes(section), ["transfers","serial-reconciliations"].includes(section)];
      const results=await Promise.allSettled(paths.map((path,index)=>needed[index] ? fetchAll(path) : Promise.resolve([] as InventoryRow[])));
      if(!alive)return;
      const failed:string[]=[];
      results.forEach((result,index)=>{
        if(result.status==="rejected"){
          if(needed[index]) failed.push(`${["Locations","Suppliers","Batches","Serial numbers"][index]}: ${getApiErrorMessage(result.reason)}`);
          return;
        }
        const rows=result.value;
        if(index===0)setLocations(rows.filter(row=>row.is_active!==false).map(row=>({id:String(row.id),name:String(row.name)})));
        if(index===1)setSuppliers(rows.filter(row=>row.is_active!==false).map(row=>({id:String(row.id),name:String(row.name)})));
        if(index===2)setBatches(rows);
        if(index===3)setSerials(rows);
      });
      setLookupErrors(previous=>[...new Set([...previous,...failed])]);setLoading(false);
    };void fetchLookups();return()=>{alive=false;};
  },[section]);

  const loadProduct = async (line:Line, product:string) => {
    patchLine(line.key,{product,variant:"",unit:"",batch:"",serial:""});
    if(!product||variants[product])return;
    try {
      const response=await inventoryGet(`/api/products/${encodeURIComponent(product)}`);
      const data=response.data as InventoryRow | undefined;
      setVariants(previous=>({...previous,[product]:Array.isArray(data?.variants)?data.variants as Variant[]:[]}));
    } catch(error){setLocalError(`Could not load product variants: ${getApiErrorMessage(error)}`);}
  };
  const multiple = ["adjustments","transfers","counts","serial-counts","purchases"].includes(section);
  const needsProduct = ["opening","reorder","adjustments","transfers","counts","serial-counts","purchases"].includes(section);
  const selectedSerials = useMemo(()=>serials.filter(row => fields.action === "RESTORE" ? ["LOST","DAMAGED"].includes(String(row.serial_status)) : row.serial_status === "AVAILABLE" && row.current_location_id === fields.location_id),[serials,fields.action,fields.location_id]);

  const submit = async (event:React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();setLocalError("");
    try {
      const location=fields.location_id;
      const linePayload=(line:Line) => {
        const variant=variants[line.product]?.find(v=>v.id===line.variant);
        if(!variant) throw new Error("Select a product and variant for every line.");
        const batchTracked=["BATCH","BATCH_EXPIRY"].includes(variant.tracking_policy);
        const serialTracked=variant.tracking_policy==="SERIAL";
        if(!line.unit && section!=="serial-counts") throw new Error("Select a unit for every line.");
        if(["adjustments","counts"].includes(section) && serialTracked) throw new Error("Use serial counting or reconciliation for serial-tracked products.");
        if(["adjustments","transfers","counts"].includes(section) && batchTracked && !line.batch) throw new Error("Select a batch for each batch-tracked line.");
        if(section==="transfers" && serialTracked && !line.serial) throw new Error("Select the serial number to transfer.");
        const common={product_variant_id:line.variant,unit_id:line.unit,...(batchTracked&&line.batch?{batch_id:line.batch}:{})};
        if(section==="adjustments")return {...common,location_id:location,direction:line.direction,quantity:line.quantity,reason:line.reason};
        if(section==="transfers")return {...common,quantity:Number(line.quantity),...(serialTracked?{inventory_serial_id:line.serial}:{})};
        if(section==="counts")return {...common,location_id:location,counted_quantity:Number(line.quantity)};
        if(section==="purchases")return {product_variant_id:line.variant,unit_id:line.unit,quantity:line.quantity,unit_cost:line.unitCost,selling_price:line.sellingPrice,discount_amount:line.discount,tax_amount:line.tax,allocated_freight_amount:line.freight,allocated_other_cost:line.otherCost,...(line.recoverableTax!==""?{recoverable_tax_amount:line.recoverableTax}:{}),...(batchTracked?{batch_number:line.batchNumber,...(line.manufacture?{manufacture_date:line.manufacture}:{}),...(line.expiry?{expiry_date:line.expiry}:{})}:{}),...(serialTracked?{serial_numbers:line.serialNumbers.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)}:{})};
        return common;
      };
      let path="", method:Method="POST", body:Record<string,unknown>={};
      if(section==="locations"){path=inventoryPaths.locations;body={code:fields.code,name:fields.name,location_type:fields.location_type,...(fields.description?{description:fields.description}:{}),...(fields.parent_id?{parent_id:fields.parent_id}:{}),...(fields.minimum_temperature?{minimum_temperature:Number(fields.minimum_temperature)}:{}),...(fields.maximum_temperature?{maximum_temperature:Number(fields.maximum_temperature)}:{})};}
      else if(section==="suppliers"){if(!fields.name.trim())throw new Error("Supplier name is required.");path=inventoryPaths.suppliers;body={name:fields.name.trim(),...Object.fromEntries(["supplier_code","contact_person","phone","alternate_phone","email","address","city","notes"].map(key=>[key,fields[key]?.trim()]).filter(([,value])=>Boolean(value)))};}
      else if(section==="reorder"){const line=lines[0]!;if(!line.variant||!location)throw new Error("Select a variant and location.");path=`${inventoryPaths.reorder}/${line.variant}/${location}`;method="PUT";body={minimum_quantity:fields.minimum_quantity,target_quantity:fields.target_quantity||null};}
      else if(section==="opening") {const line=lines[0]!;const variant=variants[line.product]?.find(v=>v.id===line.variant);if(!variant||!line.unit||!location)throw new Error("Select a product, variant, unit and location.");const batchTracked=["BATCH","BATCH_EXPIRY"].includes(variant.tracking_policy);if(batchTracked&&!line.batch&&!line.batchNumber)throw new Error("Select an existing batch or enter a new batch number.");body={product_variant_id:line.variant,location_id:location,unit_id:line.unit,quantity:line.quantity,idempotency_key:requestKey,...(fields.unit_cost?{unit_cost:fields.unit_cost}:{}),...(fields.notes?{notes:fields.notes}:{}),...(batchTracked?(line.batch?{batch_id:line.batch}:{batch:{batch_number:line.batchNumber,...(line.manufacture?{manufacture_date:line.manufacture}:{}),...(line.expiry?{expiry_date:line.expiry}:{})}}):{}),...(variant.tracking_policy==="SERIAL"?{serial_numbers:line.serialNumbers.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)}:{})};path=inventoryPaths.openingStock;}
      else if(section==="serial-reconciliations"){path=inventoryPaths.serialReconciliations;body={inventory_serial_id:fields.serial_id,location_id:location,action:fields.action,reason:fields.reason,idempotency_key:requestKey,...(fields.notes?{notes:fields.notes}:{})};}
      else if(section==="serial-counts"){path=inventoryPaths.serialCounts;body={location_id:location,product_variant_ids:lines.map(line=>line.variant),...(fields.notes?{notes:fields.notes}:{})};}
      else if(section==="adjustments"){path=inventoryPaths.adjustments;body={adjustment_reason:fields.reason,items:lines.map(linePayload),...(fields.notes?{notes:fields.notes}:{})};}
      else if(section==="transfers"){path=inventoryPaths.transfers;body={source_location_id:fields.source_location_id,destination_location_id:fields.destination_location_id,items:lines.map(linePayload),...(fields.reason?{reason:fields.reason}:{}),...(fields.notes?{notes:fields.notes}:{})};}
      else if(section==="counts"){path=inventoryPaths.counts;body={items:lines.map(linePayload),...(fields.notes?{notes:fields.notes}:{})};}
      else if(section==="purchases"){path=inventoryPaths.purchases;body={supplier_id:fields.supplier_id,location_id:location,items:lines.map(linePayload),...(fields.invoice?{supplier_invoice_number:fields.invoice}:{}),...(fields.purchase_date?{purchase_date:fields.purchase_date}:{}),...(fields.notes?{notes:fields.notes}:{})};}
      else throw new Error("This form is not available yet.");
      await onSubmit({path,method,body});
    } catch(error){setLocalError(getApiErrorMessage(error));}
  };

  return <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
    <div className="space-y-5 overflow-y-auto p-5">
      {lookupErrors.length>0&&<div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">Some choices could not be loaded: {lookupErrors.join("; ")}. Check your connection or permissions.</div>}
      {localError&&<div role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{localError}</div>}
      {section==="locations"&&<div className="grid gap-4 sm:grid-cols-2">{input("Location name",fields.name??"",v=>set("name",v),{required:true})}{input("Location code",fields.code??"",v=>set("code",v),{required:true,placeholder:"e.g. MAIN-STORE"})}{select("Location type",fields.location_type??"",v=>set("location_type",v),["STORE_ROOM","SHELF","COUNTER","REFRIGERATOR","FREEZER","DISPLAY","OTHER"].map(id=>({id,name:id.replaceAll("_"," ")})))}{select("Parent location (optional)",fields.parent_id??"",v=>set("parent_id",v),locations,false)}{input("Minimum temperature °C (optional)",fields.minimum_temperature??"",v=>set("minimum_temperature",v),{type:"number",step:"0.01"})}{input("Maximum temperature °C (optional)",fields.maximum_temperature??"",v=>set("maximum_temperature",v),{type:"number",step:"0.01"})}{input("Description (optional)",fields.description??"",v=>set("description",v))}</div>}
      {section==="suppliers"&&<div className="grid gap-4 sm:grid-cols-2">{input("Supplier name *",fields.name??"",v=>set("name",v),{required:true})}{input("Supplier code (optional)",fields.supplier_code??"",v=>set("supplier_code",v))}{input("Contact person (optional)",fields.contact_person??"",v=>set("contact_person",v))}{input("Phone (optional)",fields.phone??"",v=>set("phone",v),{type:"tel"})}{input("Alternate phone (optional)",fields.alternate_phone??"",v=>set("alternate_phone",v),{type:"tel"})}{input("Email (optional)",fields.email??"",v=>set("email",v),{type:"email"})}{input("Address (optional)",fields.address??"",v=>set("address",v))}{input("City (optional)",fields.city??"",v=>set("city",v))}{input("Notes (optional)",fields.notes??"",v=>set("notes",v))}</div>}
      {section==="purchases"&&<div className="grid gap-4 sm:grid-cols-2">{select("Supplier",fields.supplier_id??"",v=>set("supplier_id",v),suppliers)}{input("Supplier invoice (optional)",fields.invoice??"",v=>set("invoice",v))}{input("Purchase date (optional)",fields.purchase_date??"",v=>set("purchase_date",v),{type:"date"})}</div>}
      {["opening","reorder","adjustments","counts","serial-counts","serial-reconciliations","purchases"].includes(section)&&select("Location",fields.location_id??"",v=>set("location_id",v),locations)}
      {section==="transfers"&&<div className="grid gap-4 sm:grid-cols-2">{select("From location",fields.source_location_id??"",v=>set("source_location_id",v),locations)}{select("To location",fields.destination_location_id??"",v=>set("destination_location_id",v),locations.filter(l=>l.id!==fields.source_location_id))}</div>}
      {["adjustments","serial-reconciliations"].includes(section)&&input("Reason",fields.reason??"",v=>set("reason",v),{required:true,placeholder:"Why is this change needed?"})}
      {section==="serial-reconciliations"&&<div className="grid gap-4 sm:grid-cols-2">{select("Action",fields.action??"",v=>{set("action",v);set("serial_id","");},[{id:"MARK_LOST",name:"Mark lost"},{id:"MARK_DAMAGED",name:"Mark damaged"},{id:"RESTORE",name:"Restore to stock"}])}{select("Serial number",fields.serial_id??"",v=>set("serial_id",v),selectedSerials.map(row=>({id:String(row.id),name:`${display(row,"serial_number")??"Serial"} · ${display(row,"product_name")??""}`})))}</div>}
      {section==="reorder"&&<div className="grid gap-4 sm:grid-cols-2">{input("Minimum quantity",fields.minimum_quantity??"",v=>set("minimum_quantity",v),{type:"number",min:"0",step:"any",required:true})}{input("Target quantity (optional)",fields.target_quantity??"",v=>set("target_quantity",v),{type:"number",min:"0",step:"any"})}<p className="text-xs text-muted-foreground sm:col-span-2">Quantities are in the product’s base unit. An alert appears when available, unexpired stock is at or below the minimum.</p></div>}
      {needsProduct&&<div className="space-y-4"><div><h3 className="text-sm font-semibold">{multiple?"Items":"Product"}</h3><p className="mt-1 text-xs text-muted-foreground">Search and choose a product for each item. Up to 100 matches are shown.</p></div>
        {lines.map((line,index)=>{const selected=variants[line.product]?.find(v=>v.id===line.variant);const options=(variants[line.product]??[]).filter(v=>v.is_active!==false&&(section!=="serial-counts"||v.tracking_policy==="SERIAL"));const batchTracked=selected&&["BATCH","BATCH_EXPIRY"].includes(selected.tracking_policy);const serialTracked=selected?.tracking_policy==="SERIAL";const unitOptions=(selected?.units??[]).filter(u=>(section!=="purchases"||u.is_purchase_unit!==false)&&(!(section==="transfers"&&serialTracked)||Number(u.conversion_factor)===1)).map(u=>({id:u.unit_id,name:`${u.name??u.code??"Unit"} (${u.conversion_factor??1} base units)`}));const batchOptions=batches.filter(b=>b.product_variant_id===line.variant).map(b=>({id:String(b.id),name:`${String(b.batch_number)}${b.expiry_date?` · expires ${String(b.expiry_date).slice(0,10)}`:""}`}));const serialOptions=serials.filter(s=>s.product_variant_id===line.variant&&s.serial_status==="AVAILABLE"&&s.current_location_id===fields.source_location_id).map(s=>({id:String(s.id),name:String(s.serial_number)}));return <fieldset key={line.key} className="space-y-3 rounded-lg border p-4"><div className="flex items-center justify-between"><legend className="text-sm font-medium">{multiple?`Item ${index+1}`:"Product details"}</legend>{multiple&&lines.length>1&&<Button type="button" size="sm" variant="ghost" onClick={()=>setLines(previous=>previous.filter(item=>item.key!==line.key))}><Trash2 className="size-4" /> Remove</Button>}</div><div className="grid gap-3 sm:grid-cols-2"><InventoryProductPicker value={line.product} onChange={v=>void loadProduct(line,v)} />{select("Variant",line.variant,v=>patchLine(line.key,{variant:v,unit:"",batch:"",serial:"",quantity:section==="transfers"&&options.find(option=>option.id===v)?.tracking_policy==="SERIAL"?"1":line.quantity}),options.map(v=>({id:v.id,name:`${v.variant_name} · ${v.sku_code}`})))}{selected&&section!=="serial-counts"&&section!=="reorder"&&select("Unit",line.unit,v=>patchLine(line.key,{unit:v}),unitOptions)}{selected&&!["serial-counts","reorder"].includes(section)&&input(section==="counts"?"Counted quantity":"Quantity",line.quantity,v=>patchLine(line.key,{quantity:v}),{type:"number",min:section==="counts"?"0":"0.00000001",step:"any",required:true,disabled:section==="transfers"&&serialTracked})}
          {batchTracked&&["adjustments","transfers","counts","opening"].includes(section)&&select(section==="opening"?"Existing batch (optional)":"Batch",line.batch,v=>patchLine(line.key,{batch:v}),batchOptions,section!=="opening")}
          {batchTracked&&((section==="opening"&&!line.batch)||section==="purchases")&&<>{input("New batch number",line.batchNumber,v=>patchLine(line.key,{batchNumber:v}),{required:true})}{input("Manufacture date",line.manufacture,v=>patchLine(line.key,{manufacture:v}),{type:"date"})}{selected?.tracking_policy==="BATCH_EXPIRY"&&input("Expiry date",line.expiry,v=>patchLine(line.key,{expiry:v}),{type:"date",required:true})}</>}
          {serialTracked&&section==="transfers"&&select("Serial number",line.serial,v=>patchLine(line.key,{serial:v,quantity:"1"}),serialOptions)}
          {serialTracked&&["opening","purchases"].includes(section)&&<label className="grid gap-1.5 text-sm font-medium sm:col-span-2">Serial numbers, one per line<textarea className="min-h-24 rounded-md border bg-background p-2 text-sm" value={line.serialNumbers} onChange={e=>patchLine(line.key,{serialNumbers:e.target.value})} required /></label>}
          {section==="adjustments"&&<>{select("Direction",line.direction,v=>patchLine(line.key,{direction:v}),[{id:"INCREASE",name:"Increase stock"},{id:"DECREASE",name:"Decrease stock"}])}{input("Item reason",line.reason,v=>patchLine(line.key,{reason:v}),{required:true})}</>}
          {section==="purchases"&&<>{input("Purchase price per selected unit",line.unitCost,v=>patchLine(line.key,{unitCost:v}),{type:"number",min:"0",step:"any",required:true})}{input("Selling price per selected unit *",line.sellingPrice,v=>patchLine(line.key,{sellingPrice:v}),{type:"number",min:"0.0001",step:"0.0001",required:true,placeholder:"Enter selling price"})}<p className="text-xs text-muted-foreground sm:col-span-2">Enter the price for one selected purchase unit. Receiving the purchase updates the base-unit selling price; other selling units use their conversion factors.</p>{input("Line discount",line.discount,v=>patchLine(line.key,{discount:v}),{type:"number",min:"0",step:"any"})}{input("Line tax",line.tax,v=>patchLine(line.key,{tax:v}),{type:"number",min:"0",step:"any"})}{input("Recoverable tax (optional)",line.recoverableTax,v=>patchLine(line.key,{recoverableTax:v}),{type:"number",min:"0",step:"any"})}{input("Allocated freight",line.freight,v=>patchLine(line.key,{freight:v}),{type:"number",min:"0",step:"any"})}{input("Other acquisition costs",line.otherCost,v=>patchLine(line.key,{otherCost:v}),{type:"number",min:"0",step:"any"})}</>}
        </div>{selected&&<p className="text-xs text-muted-foreground">Tracking: {selected.tracking_policy.replaceAll("_"," ").toLowerCase()}{unitOptions.length===0&&section!=="serial-counts"&&section!=="reorder"?" · No units configured for this variant.":""}</p>}</fieldset>})}
        {multiple&&<Button type="button" variant="outline" size="sm" onClick={()=>setLines(previous=>[...previous,newLine()])}><Plus className="size-4" /> Add another item</Button>}
      </div>}
      {section==="opening"&&input("Cost per selected unit (optional)",fields.unit_cost??"",v=>set("unit_cost",v),{type:"number",min:"0",step:"any"})}
      {!["locations","suppliers","reorder"].includes(section)&&input("Notes (optional)",fields.notes??"",v=>set("notes",v))}
      {loading&&<p className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-3 animate-spin" /> Loading choices…</p>}
    </div>
    <div className="flex justify-end gap-2 border-t p-4"><Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy||loading}>{busy&&<LoaderCircle className="size-4 animate-spin" />} Save</Button></div>
  </form>;
}
