"use client";

import { useCallback, useEffect, useState } from "react";
import { createProductAttribute, deleteProductAttribute, getProductAttributes, type ProductAttributeRecord } from "@/lib/products/master-data-management-api";

type DataType = "TEXT" | "NUMBER" | "BOOLEAN" | "DATE";

export default function CategoryAttributeManager({ categoryId, onChanged }: { categoryId: string; onChanged?: () => void }) {
  const [items, setItems] = useState<ProductAttributeRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [dataType, setDataType] = useState<DataType>("TEXT");
  const [unit, setUnit] = useState("");
  const [required, setRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const all: ProductAttributeRecord[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const result = await getProductAttributes({ scope: "category", category_id: categoryId, page, limit: 100 });
      all.push(...result.data);
      totalPages = result.pagination.totalPages;
      page++;
    } while (page <= totalPages);
    setItems(all);
  }, [categoryId]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    getProductAttributes({ scope: "category", category_id: categoryId, page: 1, limit: 100 })
      .then(async first => {
        const all = [...first.data];
        for (let page = 2; page <= first.pagination.totalPages; page++) {
          all.push(...(await getProductAttributes({ scope: "category", category_id: categoryId, page, limit: 100 })).data);
        }
        if (active) { setItems(all); setError(""); }
      }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Unable to load attributes."); });
    return () => { active = false; };
  }, [categoryId, open]);

  async function add() {
    if (!name.trim()) { setError("Enter an attribute name."); return; }
    setBusy(true); setError("");
    try {
      await createProductAttribute({ category_id: categoryId, name: name.trim(), data_type: dataType, unit_label: unit.trim() || null, is_required: required });
      setName(""); setUnit(""); setRequired(false);
      await load(); onChanged?.();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to add attribute."); }
    finally { setBusy(false); }
  }

  async function remove(id: string) {
    setBusy(true); setError("");
    try { await deleteProductAttribute(id); await load(); onChanged?.(); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to archive attribute."); }
    finally { setBusy(false); }
  }

  const input = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
  return <div className="rounded-lg border border-slate-200 p-3">
    <button type="button" className="text-sm font-semibold text-emerald-700" onClick={() => setOpen(value => !value)} aria-expanded={open}>{open ? "Hide category attributes" : "Manage category attributes"}</button>
    {open && <div className="mt-3 space-y-3">
      <p className="text-xs text-slate-600">Changes are saved immediately for this category. Archiving an attribute keeps values already recorded on products.</p>
      {items.length === 0 ? <p className="text-sm text-slate-500">No category-specific attributes yet.</p> : items.map(item => <div key={item.id} className="flex items-center justify-between gap-2 border-b py-2 text-sm"><span>{item.name} {item.is_required ? "(required)" : ""}</span><button type="button" disabled={busy} onClick={() => remove(item.id)} className="text-red-700 disabled:opacity-50">Archive</button></div>)}
      <div className="grid gap-2 sm:grid-cols-2"><input className={input} value={name} onChange={e => setName(e.target.value)} placeholder="Attribute name" maxLength={120}/><select className={input} value={dataType} onChange={e => setDataType(e.target.value as DataType)}><option value="TEXT">Text</option><option value="NUMBER">Number</option><option value="BOOLEAN">Yes / No</option><option value="DATE">Date</option></select><input className={input} value={unit} onChange={e => setUnit(e.target.value)} placeholder="Unit label (optional)" maxLength={30}/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={required} onChange={e => setRequired(e.target.checked)}/>Required</label></div>
      <button type="button" disabled={busy} onClick={add} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Add attribute</button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>}
  </div>;
}
