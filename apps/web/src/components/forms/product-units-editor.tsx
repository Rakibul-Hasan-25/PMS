"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/api/client";
import type { ProductVariant } from "@/lib/products/types";

type UnitOption = { id: string; name: string };
type UnitRow = { unit_id: string; name?: string; code?: string; conversion_factor: string | number; is_purchase_unit: boolean; is_sale_unit: boolean };

export function ProductUnitsEditor({ variants, units }: { variants: ProductVariant[]; units: UnitOption[] }) {
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const [rowsByVariant, setRowsByVariant] = useState<Record<string, UnitRow[]>>(() => Object.fromEntries(variants.map(v => [v.id, v.units.map(u => ({...u}))])));
  const [newUnit, setNewUnit] = useState("");
  const [newFactor, setNewFactor] = useState("1");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const variant = variants.find(v => v.id === variantId);
  const rows = rowsByVariant[variantId] ?? [];
  function updateRow(id: string, patch: Partial<UnitRow>) { setRowsByVariant(current => ({...current, [variantId]: rows.map(row => row.unit_id === id ? {...row, ...patch} : row)})); }
  async function save(row: UnitRow) {
    setMessage(""); const factor=Number(row.conversion_factor);
    if (!Number.isFinite(factor) || factor<=0 || (!row.is_purchase_unit && !row.is_sale_unit)) { setMessage("Enter a positive conversion and select purchase or sale."); return; }
    setBusy(true); try { await apiRequest(`/api/product-variant-units/variants/${encodeURIComponent(variantId)}/units/${encodeURIComponent(row.unit_id)}`, {method:"PATCH",body:{conversion_factor:factor,is_purchase_unit:row.is_purchase_unit,is_sale_unit:row.is_sale_unit}}); setMessage("Unit saved. Existing stock and transaction quantities remain unchanged."); } catch(error) { setMessage(error instanceof Error ? error.message : "Unable to save unit."); } finally { setBusy(false); }
  }
  async function add() {
    setMessage(""); const factor=Number(newFactor); if(!newUnit || !Number.isFinite(factor) || factor<=0) {setMessage("Select a unit and enter a positive conversion.");return;}
    setBusy(true); try { await apiRequest(`/api/product-variant-units/variants/${encodeURIComponent(variantId)}`,{method:"POST",body:{unit_id:newUnit,conversion_factor:factor,is_purchase_unit:true,is_sale_unit:true,is_base_unit:false}}); const name=units.find(u=>u.id===newUnit)?.name; setRowsByVariant(current=>({...current,[variantId]:[...rows,{unit_id:newUnit,name,conversion_factor:factor,is_purchase_unit:true,is_sale_unit:true}]})); setNewUnit("");setNewFactor("1");setMessage("Unit added."); } catch(error) {setMessage(error instanceof Error?error.message:"Unable to add unit.");} finally{setBusy(false);}
  }
  async function remove(row: UnitRow) {
    if (row.unit_id === variant?.base_unit_id || !window.confirm(`Remove ${row.name ?? row.code ?? "this unit"} from this variant? Units used by existing transactions may not be removable.`)) return;
    setBusy(true);setMessage("");
    try { await apiRequest(`/api/product-variant-units/variants/${encodeURIComponent(variantId)}/units/${encodeURIComponent(row.unit_id)}`,{method:"DELETE"});setRowsByVariant(current=>({...current,[variantId]:(current[variantId] ?? []).filter(item=>item.unit_id!==row.unit_id)}));setMessage("Unit removed."); }
    catch(error){setMessage(error instanceof Error ? error.message : "Unable to remove unit.");}finally{setBusy(false);}
  }
  if(!variants.length) return null;
  return <section className="rounded-xl border border-gray-200 p-4 space-y-4"><h3 className="font-semibold">Variant units</h3><p className="text-sm text-gray-600">Conversions are expressed in base units. Changes affect future transactions; previously recorded quantities stay unchanged. Unit changes are saved separately.</p><label className="block text-sm">Variant<select className="mt-1 w-full rounded-lg border p-2" value={variantId} onChange={event=>{setVariantId(event.target.value);setNewUnit("");setMessage("");}}>{variants.map(v=><option key={v.id} value={v.id}>{v.variant_name} ({v.sku_code})</option>)}</select></label>{rows.map(row=><div key={row.unit_id} className="flex flex-wrap items-end gap-3 border-t pt-3"><div className="min-w-32 flex-1 text-sm font-medium">{row.name ?? row.code ?? "Unit"}{row.unit_id===variant?.base_unit_id && <span className="block text-xs text-gray-500">Base unit (locked)</span>}</div><label className="text-sm">Base units per unit<input className="mt-1 block w-32 rounded-lg border p-2" type="number" min="0.00000001" step="any" value={row.conversion_factor} disabled={row.unit_id===variant?.base_unit_id} onChange={e=>updateRow(row.unit_id,{conversion_factor:e.target.value})}/></label><label className="text-sm"><input type="checkbox" checked={row.is_purchase_unit} onChange={e=>updateRow(row.unit_id,{is_purchase_unit:e.target.checked})}/> Purchase</label><label className="text-sm"><input type="checkbox" checked={row.is_sale_unit} onChange={e=>updateRow(row.unit_id,{is_sale_unit:e.target.checked})}/> Sale</label><button type="button" disabled={busy} onClick={()=>void save(row)} className="rounded border px-3 py-2 text-sm">Save unit</button>{row.unit_id!==variant?.base_unit_id&&<button type="button" disabled={busy} onClick={()=>void remove(row)} className="rounded border border-red-300 px-3 py-2 text-sm text-red-700">Remove</button>}</div>)}<div className="flex flex-wrap items-end gap-3 border-t pt-3"><label className="min-w-40 flex-1 text-sm">Add unit<select value={newUnit} onChange={e=>setNewUnit(e.target.value)} className="mt-1 block w-full rounded-lg border p-2"><option value="">Select unit</option>{units.filter(u=>!rows.some(row=>row.unit_id===u.id)).map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label><label className="text-sm">Base units per unit<input className="mt-1 block w-32 rounded-lg border p-2" type="number" min="0.00000001" step="any" value={newFactor} onChange={e=>setNewFactor(e.target.value)}/></label><button type="button" disabled={busy} onClick={()=>void add()} className="rounded border px-3 py-2 text-sm">Add unit</button></div>{message&&<p role="status" className="text-sm text-gray-700">{message}</p>}</section>;
}
