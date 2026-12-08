"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getApiErrorMessage } from "@/lib/api/handle-api-error";
import { inventoryGet, inventoryMutate, type InventoryRow } from "@/lib/inventory/api";

type Method = "POST" | "PUT" | "PATCH" | "DELETE" | "GET";
export type InventoryWorkflowAction = { label: string; suffix: string; method?: Method; pathFor?: (row: InventoryRow) => string };
export interface WorkflowDialogProps {
  sectionId: string;
  row: InventoryRow;
  action: InventoryWorkflowAction;
  basePath: string;
  onClose: () => void;
  onSaved: () => void;
}

const humanize = (key: string) => key.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
const display = (value: unknown) => value == null || value === "" ? "—" : typeof value === "boolean" ? (value ? "Yes" : "No") : String(value);
const hiddenField = (key: string) => key === "id" || key.endsWith("_id") || key === "idempotency_key" || key === "snapshot_revision";
const isRecord = (value: unknown): value is InventoryRow => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";

function DetailFields({ value }: { value: InventoryRow }) {
  const fields = Object.entries(value).filter(([key, field]) => !hiddenField(key) && !Array.isArray(field) && (field === null || typeof field !== "object"));
  return <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{fields.map(([key, field]) => <div key={key}><dt className="text-xs text-muted-foreground">{humanize(key)}</dt><dd className="mt-1 break-words text-sm font-medium">{display(field)}</dd></div>)}</dl>;
}

function EditablePurchaseItem({ item, path, onUpdated }: { item: InventoryRow; path: string; onUpdated: () => Promise<void> }) {
  const [price, setPrice] = useState(text(item.selling_price));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!/^(?:0|[1-9]\d{0,15})(?:\.\d{1,4})?$/.test(price) || !/[1-9]/.test(price)) { setError("Enter a selling price greater than zero, with up to four decimal places."); return; }
    setSaving(true); setError("");
    try { await inventoryMutate(`${path}/items/${encodeURIComponent(text(item.id))}/selling-price`, "PATCH", { selling_price: price }); await onUpdated(); }
    catch (e) { setError(getApiErrorMessage(e)); }
    finally { setSaving(false); }
  }
  return <div className="space-y-3 rounded-xl border p-4"><DetailFields value={item} /><div className="flex flex-wrap items-end gap-3"><label className="min-w-40 flex-1 text-sm">Selling price per purchased unit<Input type="number" min="0.0001" step="0.0001" value={price} onChange={e => setPrice(e.target.value)} /></label><Button size="sm" onClick={() => void save()} disabled={saving}>{saving ? <LoaderCircle className="size-4 animate-spin" /> : "Save price"}</Button></div>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</div>;
}

function EditableCountItem({ item, serial, path, enabled, onUpdated }: { item: InventoryRow; serial: boolean; path: string; enabled: boolean; onUpdated: () => Promise<void> }) {
  const [quantity, setQuantity] = useState(text(item.counted_quantity));
  const [observation, setObservation] = useState(text(item.observation) || "PRESENT");
  const [reason, setReason] = useState(text(item.reason));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    setError("");
    const count = Number(quantity);
    if (!serial && (quantity.trim() === "" || !Number.isFinite(count) || count < 0)) { setError("Enter a quantity of zero or more."); return; }
    if (serial && observation === "MISSING" && !reason.trim()) { setError("Please provide a reason for the missing item."); return; }
    setSaving(true);
    try {
      await inventoryMutate(`${path}/items/${encodeURIComponent(String(item.id))}`, "PATCH", serial ? { observation, reason: observation === "MISSING" ? reason.trim() : null } : { counted_quantity: count });
      await onUpdated();
    } catch (e) { setError(getApiErrorMessage(e)); }
    finally { setSaving(false); }
  }
  return <div className="space-y-3 rounded-xl border p-4">
    <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">{text(item.product_name) || text(item.variant_name) || "Stock item"}</p><p className="text-xs text-muted-foreground">{[text(item.variant_name), text(item.sku_code), text(item.serial_number), text(item.batch_number), text(item.location_name)].filter(Boolean).join(" · ")}</p></div>{serial && item.observation != null && <span className="rounded-full bg-muted px-2 py-1 text-xs">{humanize(String(item.observation).toLowerCase())}</span>}</div>
    {!serial && <p className="text-xs text-muted-foreground">System quantity: {display(item.system_quantity)} · Counted quantity: {display(item.counted_quantity)} {item.count_confirmed === false ? "· Awaiting confirmation" : ""}</p>}
    {enabled && <div className="flex flex-wrap items-end gap-3">{serial ? <><label className="min-w-40 flex-1 text-sm">Observation<select value={observation} onChange={e => setObservation(e.target.value)} className="mt-1 h-10 w-full rounded-md border bg-background px-3"><option value="PRESENT">Present</option><option value="MISSING">Missing</option></select></label>{observation === "MISSING" && <label className="min-w-40 flex-1 text-sm">Reason<Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Describe what happened" /></label>}</> : <label className="min-w-40 flex-1 text-sm">Physical quantity<Input type="number" min="0" step="any" value={quantity} onChange={e => setQuantity(e.target.value)} /></label>}<Button size="sm" onClick={() => void save()} disabled={saving}>{saving ? <LoaderCircle className="size-4 animate-spin" /> : "Save"}</Button></div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}

export function WorkflowDialog({ sectionId, row, action, basePath, onClose, onSaved }: WorkflowDialogProps) {
  const id = text(row.id);
  const path = action.pathFor?.(row) ?? `${basePath}/${encodeURIComponent(id)}${action.suffix}`;
  const detailPath = `${basePath}/${encodeURIComponent(id)}`;
  const isGet = action.method === "GET";
  const isEdit = action.label === "Edit" && ["locations", "suppliers"].includes(sectionId);
  const [details, setDetails] = useState<unknown>(null);
  const [loading, setLoading] = useState(isGet);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const [fields, setFields] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, text(v)])));
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !saving) onClose(); }; document.addEventListener("keydown", onKey); return () => document.removeEventListener("keydown", onKey); }, [onClose, saving]);
  useEffect(() => { if (!isGet) return; let cancelled = false; inventoryGet(path).then(response => { if (!cancelled) setDetails(response.data ?? null); }).catch(e => { if (!cancelled) setError(getApiErrorMessage(e)); }).finally(() => { if (!cancelled) setLoading(false); }); return () => { cancelled = true; }; }, [isGet, path]);
  async function refreshDetails() { const response = await inventoryGet(detailPath); setDetails(response.data ?? null); }
  async function submit() {
    setError("");
    let body: Record<string, unknown> | undefined;
    if (action.suffix === "/reject") {
      if (!reason.trim()) { setError("Please explain why this is being rejected."); return; }
      body = sectionId === "serial-counts" ? { reason: reason.trim() } : { rejection_reason: reason.trim() };
    } else if (action.suffix === "/payments") {
      if (!/^(?:0|[1-9]\d{0,15})(?:\.\d{1,4})?$/.test(amount) || !/[1-9]/.test(amount)) { setError("Enter a valid amount greater than zero (up to four decimal places)."); return; }
      body = { payment_method: paymentMethod, amount, payment_reference: reference.trim() || null, notes: notes.trim() || null, idempotency_key: key };
    } else if (isEdit && sectionId === "locations") {
      if (!fields.name?.trim() || !fields.code?.trim()) { setError("Name and code are required."); return; }
      body = { name: fields.name.trim(), code: fields.code.trim(), location_type: fields.location_type, description: fields.description?.trim() || null, minimum_temperature: fields.minimum_temperature?.trim() ? Number(fields.minimum_temperature) : null, maximum_temperature: fields.maximum_temperature?.trim() ? Number(fields.maximum_temperature) : null };
    } else if (isEdit && sectionId === "suppliers") {
      if (!fields.name?.trim()) { setError("Supplier name is required."); return; }
      body = { name: fields.name.trim(), supplier_code: fields.supplier_code?.trim() || null, contact_person: fields.contact_person?.trim() || null, phone: fields.phone?.trim() || null, alternate_phone: fields.alternate_phone?.trim() || null, email: fields.email?.trim() || null, address: fields.address?.trim() || null, city: fields.city?.trim() || null, notes: fields.notes?.trim() || null };
    }
    setSaving(true);
    try { await inventoryMutate(path, action.method === "DELETE" ? "DELETE" : (action.method === "PUT" ? "PUT" : action.method === "PATCH" ? "PATCH" : "POST"), body); onSaved(); onClose(); }
    catch (e) { setError(getApiErrorMessage(e)); }
    finally { setSaving(false); }
  }
  const detail = isRecord(details) ? details : null;
  const lines = detail && Array.isArray(detail.items) ? detail.items.filter(isRecord) : [];
  const countEditable = detail && (sectionId === "counts" ? ["DRAFT", "IN_PROGRESS"].includes(text(detail.status)) : sectionId === "serial-counts" && detail.status === "IN_PROGRESS");
  const editFields = sectionId === "locations" ? ["code", "name", "location_type", "description", "minimum_temperature", "maximum_temperature"] : ["name", "supplier_code", "contact_person", "phone", "alternate_phone", "email", "address", "city", "notes"];
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={e => { if (e.currentTarget === e.target && !saving) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="workflow-title" className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl">
      <header className="flex items-center justify-between border-b p-5"><div><h2 id="workflow-title" className="text-lg font-semibold">{action.label}</h2><p className="text-sm text-muted-foreground">{text(row.product_name) || text(row.name) || text(row.adjustment_number) || text(row.transfer_number) || text(row.count_number) || text(row.purchase_number) || "Inventory record"}</p></div><button type="button" aria-label="Close" onClick={onClose} className="rounded-md p-2 hover:bg-muted"><X className="size-5" /></button></header>
      <div className="space-y-4 overflow-y-auto p-5">
        {error && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
        {loading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" /> Loading details…</p>}
        {isGet && !loading && detail && <><DetailFields value={detail} />{lines.length > 0 && <section className="space-y-3 border-t pt-4"><h3 className="font-semibold">Items</h3>{lines.map((item, index) => sectionId === "counts" || sectionId === "serial-counts" ? <EditableCountItem key={text(item.id) || index} item={item} serial={sectionId === "serial-counts"} path={detailPath} enabled={Boolean(countEditable)} onUpdated={refreshDetails} /> : sectionId === "purchases" && detail.status === "DRAFT" ? <EditablePurchaseItem key={text(item.id) || index} item={item} path={detailPath} onUpdated={refreshDetails} /> : <div key={text(item.id) || index} className="rounded-xl border p-4"><DetailFields value={item} /></div>)}</section>}{Object.entries(detail).filter(([key, value]) => key !== "items" && Array.isArray(value) && value.length > 0).map(([key, value]) => <section key={key} className="space-y-3 border-t pt-4"><h3 className="font-semibold">{humanize(key)}</h3>{(value as unknown[]).map((item, index) => isRecord(item) ? <div key={text(item.id) || index} className="rounded-xl border p-4"><DetailFields value={item} /></div> : <p key={index} className="text-sm">{display(item)}</p>)}</section>)}</>}
        {isGet && !loading && Array.isArray(details) && (details.length ? <div className="space-y-3">{details.map((item, index) => isRecord(item) ? <div key={text(item.id) || index} className="rounded-xl border p-4"><DetailFields value={item} /></div> : <p key={index}>{display(item)}</p>)}</div> : <p className="text-sm text-muted-foreground">No records found.</p>)}
        {isEdit && <div className="grid gap-4 sm:grid-cols-2">{editFields.map(field => <label key={field} className="text-sm font-medium">{humanize(field)}{field === "location_type" ? <select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={fields[field] ?? ""} onChange={e => setFields(current => ({...current,[field]:e.target.value}))}>{["STORE_ROOM","SHELF","COUNTER","REFRIGERATOR","FREEZER","DISPLAY","OTHER"].map(v => <option key={v} value={v}>{humanize(v.toLowerCase())}</option>)}</select> : <Input className="mt-1" value={fields[field] ?? ""} onChange={e => setFields(current => ({...current,[field]:e.target.value}))} />}</label>)}</div>}
        {!isGet && !isEdit && action.suffix === "/reject" && <label className="block text-sm font-medium">Reason for rejection<Input className="mt-1" value={reason} onChange={e => setReason(e.target.value)} placeholder="Explain what needs attention" /></label>}
        {!isGet && !isEdit && action.suffix === "/payments" && <div className="space-y-4"><label className="block text-sm font-medium">Payment method<select className="mt-1 h-10 w-full rounded-md border bg-background px-3" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>{["CASH","BANK_TRANSFER","CARD","MOBILE_BANKING","CHEQUE","OTHER"].map(v => <option key={v} value={v}>{humanize(v.toLowerCase())}</option>)}</select></label><label className="block text-sm font-medium">Amount<Input className="mt-1" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" /></label><label className="block text-sm font-medium">Reference (optional)<Input className="mt-1" value={reference} onChange={e => setReference(e.target.value)} /></label><label className="block text-sm font-medium">Notes (optional)<Input className="mt-1" value={notes} onChange={e => setNotes(e.target.value)} /></label></div>}
        {!isGet && !isEdit && !["/reject", "/payments"].includes(action.suffix) && <p className="text-sm text-muted-foreground">{action.suffix === "/post" || action.suffix === "/receive" || action.suffix === "/dispatch" || action.suffix === "/complete" ? "This action changes inventory records. Please confirm the details before continuing." : `Are you sure you want to ${action.label.toLowerCase()} this record?`}</p>}
      </div><footer className="flex justify-end gap-2 border-t p-4"><Button variant="outline" onClick={onClose} disabled={saving}>{isGet ? "Close" : "Cancel"}</Button>{!isGet && <Button onClick={() => void submit()} disabled={saving}>{saving && <LoaderCircle className="size-4 animate-spin" />}{action.label}</Button>}</footer>
    </section>
  </div>;
}
