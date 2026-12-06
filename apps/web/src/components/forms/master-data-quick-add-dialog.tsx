
"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";

export type QuickAddType =
  | "department"
  | "category"
  | "brand"
  | "genericName"
  | "strength"
  | "dosageForm"
  | "manufacturer"
  | "medicineCategory"
  | "baseUnit"
  | "extraUnit";

export interface QuickAddValues {
  name: string;
  code: string;
  description: string;
  symbol: string;
  allows_fraction: boolean;
  product_type: "GENERAL" | "MEDICINE" | "BOTH";
  attributes: Array<{name:string;data_type:"TEXT"|"NUMBER"|"BOOLEAN"|"DATE";unit_label:string|null;is_required:boolean}>;
}

interface Props {
  type: QuickAddType;
  departmentId: string;
  productType: "GENERAL" | "MEDICINE";
  onClose: () => void;
  onSave: (type: QuickAddType, values: QuickAddValues) => Promise<void>;
}

const TITLES: Record<QuickAddType, string> = {
  department: "Department",
  category: "Product Category",
  brand: "Brand",
  genericName: "Generic Name",
  strength: "Medicine Strength",
  dosageForm: "Dosage Form",
  manufacturer: "Manufacturer",
  medicineCategory: "Medicine Category",
  baseUnit: "Base Unit",
  extraUnit: "Additional Unit",
};

export default function MasterDataQuickAddDialog({
  type,
  departmentId,
  productType,
  onClose,
  onSave,
}: Props) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [symbol, setSymbol] = useState("");
  const [allowsFraction, setAllowsFraction] = useState(false);
  const [categoryProductType, setCategoryProductType] = useState<"GENERAL" | "MEDICINE" | "BOTH">(productType);
  const [attributes, setAttributes] = useState<QuickAddValues["attributes"]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isDepartment = type === "department";
  const isCategory = type === "category";
  const isBrand = type === "brand";
  const isUnit = type === "baseUnit" || type === "extraUnit";
  const needsCode = isDepartment || isUnit;
  const hasDescription = isDepartment || isCategory || isBrand;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!name.trim()) {
      setError("Name is required.");
      return;
    }

    if (needsCode && !code.trim()) {
      setError("Code is required.");
      return;
    }

    if (isCategory && !departmentId) {
      setError("Select a department before creating a category.");
      return;
    }

    try {
      setSaving(true);

      await onSave(type, {
        name: name.trim(),
        code: code.trim(),
        description: description.trim(),
        symbol: symbol.trim(),
        allows_fraction: allowsFraction,
        product_type: categoryProductType,
        attributes,
      });

      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to create this record.",
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 px-5 py-4">
          <h2 className="font-semibold text-gray-900">
            Add New {TITLES[type]}
          </h2>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {isCategory && (
            <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              This category will be created under the currently selected
              department.
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">
              Name *
            </label>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
              placeholder={`Enter ${TITLES[type].toLowerCase()} name`}
              maxLength={200}
              required
              autoFocus
            />
          </div>

          {needsCode && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Code *
              </label>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className={inputClass}
                placeholder="Enter unique code"
                maxLength={50}
                required
              />
            </div>
          )}

          {isCategory && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Code (Optional)
              </label>
              <input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className={inputClass}
                placeholder="Enter category code"
                maxLength={50}
              />
            </div>
          )}

          {isCategory && <div><label className="mb-1.5 block text-sm font-medium text-gray-700">Category product type *</label><select className={inputClass} value={categoryProductType} onChange={event => setCategoryProductType(event.target.value as typeof categoryProductType)}><option value="GENERAL">General products</option><option value="MEDICINE">Medicine</option><option value="BOTH">Medicine and general products</option></select><p className="mt-1 text-xs text-gray-500">Selecting this category will use its product type in the product form.</p></div>}

          {isUnit && (
            <>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-700">
                  Symbol (Optional)
                </label>
                <input
                  value={symbol}
                  onChange={(event) => setSymbol(event.target.value)}
                  className={inputClass}
                  placeholder="e.g. pcs, kg, ml"
                  maxLength={30}
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={allowsFraction}
                  onChange={(event) => setAllowsFraction(event.target.checked)}
                  className="rounded border-gray-300 text-emerald-600"
                />
                Allows fractional quantities
              </label>
            </>
          )}

          {isCategory && <div className="space-y-3 rounded-lg border p-3">
            <div className="flex items-center justify-between"><span className="text-sm font-medium">Variant attributes</span><button type="button" className="text-sm text-emerald-700" onClick={()=>setAttributes(old=>[...old,{name:"",data_type:"TEXT",unit_label:null,is_required:false}])}>+ Add attribute</button></div>
            <p className="text-xs text-gray-500">These fields will appear when adding products in this category.</p>
            {attributes.map((a,i)=><div key={i} className="space-y-2 border-t pt-2"><div className="flex gap-2"><input className={inputClass} placeholder="Attribute name" required value={a.name} onChange={e=>setAttributes(old=>old.map((x,n)=>n===i?{...x,name:e.target.value}:x))}/><button type="button" className="text-sm text-red-700" onClick={()=>setAttributes(old=>old.filter((_,n)=>n!==i))}>Remove</button></div><select className={inputClass} value={a.data_type} onChange={e=>setAttributes(old=>old.map((x,n)=>n===i?{...x,data_type:e.target.value as typeof a.data_type}:x))}><option value="TEXT">Text</option><option value="NUMBER">Number</option><option value="BOOLEAN">Yes / No</option><option value="DATE">Date</option></select><input className={inputClass} placeholder="Unit label (optional)" value={a.unit_label??""} onChange={e=>setAttributes(old=>old.map((x,n)=>n===i?{...x,unit_label:e.target.value||null}:x))}/><label className="flex gap-2 text-sm"><input type="checkbox" checked={a.is_required} onChange={e=>setAttributes(old=>old.map((x,n)=>n===i?{...x,is_required:e.target.checked}:x))}/>Required</label></div>)}
          </div>}

          {hasDescription && (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Description (Optional)
              </label>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className={inputClass}
                rows={3}
                maxLength={500}
                placeholder="Enter description"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-gray-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
