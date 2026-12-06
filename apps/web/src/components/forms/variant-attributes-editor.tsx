"use client";
import { useState } from "react";
import { apiRequest } from "@/lib/api/client";
import type { ProductVariant } from "@/lib/products/types";
import type { ProductAttributeOption } from "@/lib/products/master-data";

export function VariantAttributesEditor({variants,definitions,categoryId,onSaved}:{variants:ProductVariant[];definitions:ProductAttributeOption[];categoryId:string|null;onSaved?:()=>void}) {
  const editable=variants.filter(v=>!v.medicine);
  const [id,setId]=useState(editable[0]?.id ?? "");
  const [values,setValues]=useState<Record<string,string>>({});
  const [nameIds,setNameIds]=useState<string[]>([]);
  const [message,setMessage]=useState("");
  const [added,setAdded]=useState<string[]>([]);
  const [removed,setRemoved]=useState<string[]>([]);
  const [baseline,setBaseline]=useState<Record<string,string[]>>({});
  const [savedAttributes,setSavedAttributes]=useState<Record<string,ProductVariant["attributes"]>>({});
  const [busy,setBusy]=useState(false);
  const variant=editable.find(v=>v.id===id);
  const attributes=variant ? [...(savedAttributes[id] ?? variant.attributes).filter(a=>!removed.includes(a.attribute_definition_id)),...added.flatMap(key=>{const d=definitions.find(item=>item.id===key);return d?[{attribute_definition_id:d.id,name:d.name,unit_label:d.unit_label,value_text:""}]:[];})] : [];
  async function save() {
    if(!variant)return;
    setBusy(true);setMessage("");
    try {const response=await apiRequest<{data:{variant_name:string}}>(`/api/product-variant-attributes/variants/${encodeURIComponent(id)}`,{method:"PUT",body:{original_attribute_ids:baseline[id] ?? variant.attributes.map(a=>a.attribute_definition_id),update_name:nameIds.length>0,attributes:attributes.map(a=>({id:a.attribute_definition_id,value:values[a.attribute_definition_id] ?? a.value_text,use_in_name:nameIds.includes(a.attribute_definition_id)}))}});setBaseline(previous=>({...previous,[id]:attributes.map(a=>a.attribute_definition_id)}));setSavedAttributes(previous=>({...previous,[id]:attributes.map(a=>({...a,value_text:values[a.attribute_definition_id] ?? a.value_text}))}));setAdded([]);setRemoved([]);setMessage(`Saved. Variant name: ${response.data.variant_name}.`);onSaved?.();}catch(error){setMessage(error instanceof Error?error.message:"Unable to save attributes.");}finally{setBusy(false);}
  }
  if(!variant)return null;
  const preview=attributes.filter(a=>nameIds.includes(a.attribute_definition_id)).map(a=>`${values[a.attribute_definition_id] ?? a.value_text}${a.unit_label ? ` ${a.unit_label}` : ""}`).join(" ");
  return <section className="space-y-3 rounded-xl border p-4">
    <h3 className="font-semibold">Variant attributes</h3>
    <p className="text-sm text-gray-600">Edit values and choose which form the variant name. Product and variant IDs, barcode and base unit stay unchanged. Attribute changes save separately.</p>
    <label className="block text-sm">Variant<select className="mt-1 block w-full rounded border p-2" value={id} onChange={e=>{setId(e.target.value);setValues({});setAdded([]);setRemoved([]);setNameIds([]);setMessage("");}}>{editable.map(v=><option key={v.id} value={v.id}>{v.variant_name} ({v.sku_code})</option>)}</select></label>
    <p className="text-xs text-gray-600">Current name: {variant.variant_name}. Select attributes only if you want to update the name. Unselected attributes are still saved. Required attributes cannot be removed.</p>
    {attributes.map(a=><div key={a.attribute_definition_id} className="flex flex-wrap items-end gap-3"><label className="min-w-40 flex-1 text-sm">{a.name ?? "Attribute"}{a.unit_label ? ` (${a.unit_label})` : ""}<input className="mt-1 block w-full rounded border p-2" value={values[a.attribute_definition_id] ?? a.value_text} onChange={e=>setValues(previous=>({...previous,[a.attribute_definition_id]:e.target.value}))}/></label><label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={nameIds.includes(a.attribute_definition_id)} onChange={e=>setNameIds(previous=>e.target.checked?[...previous,a.attribute_definition_id]:previous.filter(x=>x!==a.attribute_definition_id))}/> Use in name</label><button type="button" className="rounded border px-3 py-2 text-sm" disabled={definitions.some(d=>d.id===a.attribute_definition_id&&d.is_required)} onClick={()=>{setAdded(previous=>previous.filter(x=>x!==a.attribute_definition_id));setRemoved(previous=>[...previous,a.attribute_definition_id]);setNameIds(previous=>previous.filter(x=>x!==a.attribute_definition_id));}}>Remove</button></div>)}
    <label className="block text-sm">Add attribute<select className="mt-1 block w-full rounded border p-2" value="" onChange={e=>{if(e.target.value)setAdded(previous=>[...previous,e.target.value]);}}><option value="">Choose an attribute</option>{definitions.filter(d=>(d.category_id===null||d.category_id===categoryId)&&!attributes.some(a=>a.attribute_definition_id===d.id)).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <p className="text-sm">New name: {preview || "Unchanged"}</p><button type="button" disabled={busy} onClick={()=>void save()} className="rounded border px-3 py-2 text-sm">{busy?"Saving…":"Save attributes and name"}</button>{message&&<p role="status" className="text-sm">{message}</p>}
  </section>;
}
