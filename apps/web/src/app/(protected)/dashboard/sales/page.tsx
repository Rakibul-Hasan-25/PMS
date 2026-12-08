"use client";

import {useEffect,useRef,useState} from "react";
import {inventoryGet,type InventoryRow} from "@/lib/inventory/api";
import {getApiErrorMessage} from "@/lib/api/handle-api-error";
import {Input} from "@/components/ui/input";
import {PosCart} from "@/components/inventory/pos-cart";
import {SaleInvoiceDetails} from "@/components/inventory/sale-invoice-details";
import {SalesReport} from "@/components/inventory/sales-report";
import {CustomerDues} from "@/components/inventory/customer-dues";
import {ChevronDown, ReceiptText} from "lucide-react";
import {CustomerDirectory} from "@/components/inventory/customer-directory";
import {ReturnPolicy} from "@/components/inventory/return-policy";
import {SaleReceiptPrint} from "@/components/inventory/sale-receipt-print";

const str=(v:unknown)=>v==null?"":String(v);
function formatMoney(value:unknown){const [whole="0",fraction=""]=String(value??"0").split(".");return "\u09f3"+whole.replace(/\B(?=(\d{3})+(?!\d))/g,",")+"."+fraction.replace(/0+$/,"").padEnd(2,"0");}
function formatSaleDate(value:unknown){const date=new Date(str(value));return Number.isNaN(date.getTime())?"Date unavailable":new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Dhaka",dateStyle:"medium",timeStyle:"short"}).format(date);}
type SalesSection="pos"|"invoices"|"customers"|"dues"|"reports";
const todayInDhaka=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export default function SalesPage(){
  const [active,setActive]=useState<SalesSection>("pos");
  const [settings,setSettings]=useState<InventoryRow|null>(null);
  const [shop,setShop]=useState<InventoryRow|null>(null);
  const [locations,setLocations]=useState<InventoryRow[]>([]);
  const [location,setLocation]=useState("");
  const [query,setQuery]=useState("");
  const [products,setProducts]=useState<InventoryRow[]>([]);
  const cartRef=useRef<{addProduct:(product:InventoryRow)=>Promise<void>}>(null);
  const [sales,setSales]=useState<InventoryRow[]>([]);
  const [salesLoading,setSalesLoading]=useState(false);
  const [receipt,setReceipt]=useState<InventoryRow|null>(null);
  const [openedId,setOpenedId]=useState("");
  const [loadingId,setLoadingId]=useState("");
  const requestSeq=useRef(0);
  const [salesSearch,setSalesSearch]=useState("");
  const [page,setPage]=useState(1);
  const [hasNext,setHasNext]=useState(false);
  const [from,setFrom]=useState(todayInDhaka);const [to,setTo]=useState(todayInDhaka);const [report,setReport]=useState<InventoryRow|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{let live=true;Promise.all([inventoryGet("/api/sales/settings"),inventoryGet("/api/sales/locations"),inventoryGet("/api/sales/shop")]).then(([s,l,p])=>{if(!live)return;const value=s.data&&!Array.isArray(s.data)?s.data:null;setSettings(value);setLocation(str(value?.selling_location_id));setLocations(Array.isArray(l.data)?l.data:[]);setShop(p.data&&!Array.isArray(p.data)?p.data:null);}).catch(e=>{if(live)setError(getApiErrorMessage(e));});return()=>{live=false;};},[]);
  useEffect(()=>{if(active!=="invoices")return;let live=true;const timer=setTimeout(()=>{setSalesLoading(true);inventoryGet("/api/sales",{search:salesSearch,page}).then(r=>{if(live){setSales(Array.isArray(r.data)?r.data:[]);setHasNext(Boolean((r.pagination as unknown as {hasNextPage?:boolean}|undefined)?.hasNextPage));}}).catch(e=>{if(live)setError(getApiErrorMessage(e));}).finally(()=>{if(live)setSalesLoading(false);});},250);return()=>{live=false;clearTimeout(timer);};},[active,salesSearch,page]);
  useEffect(()=>{if(!query.trim()||!location)return;let live=true;const timer=setTimeout(()=>{inventoryGet("/api/sales/products",{search:query.trim(),location_id:location}).then(r=>{if(live)setProducts(Array.isArray(r.data)?r.data:[]);}).catch(e=>{if(live)setError(getApiErrorMessage(e));});},250);return()=>{live=false;clearTimeout(timer);};},[query,location]);
  useEffect(()=>{if(active!=="reports"||!from||!to||from>to)return;let live=true;inventoryGet("/api/sales/reports/summary",{from,to}).then(r=>{if(live)setReport(r.data&&!Array.isArray(r.data)?r.data:null);}).catch(e=>{if(live)setError(getApiErrorMessage(e));});return()=>{live=false;};},[active,from,to]);
  async function showSale(id:string, resetHistory=false){
    const sequence=++requestSeq.current;
    setOpenedId(id);setLoadingId(id);setError("");
    if(str(receipt?.id)!==id)setReceipt(null);
    try{
      const r=await inventoryGet(`/api/sales/${encodeURIComponent(id)}`);
      if(sequence!==requestSeq.current)return;
      if(!r.data||Array.isArray(r.data))throw new Error("Unable to load this invoice.");
      setReceipt(r.data);
      const h=await inventoryGet("/api/sales",resetHistory?{page:1}:{search:salesSearch,page});
      if(sequence!==requestSeq.current)return;
      setSales(Array.isArray(h.data)?h.data:[]);setHasNext(Boolean((h.pagination as unknown as {hasNextPage?:boolean}|undefined)?.hasNextPage));
    }catch(e){if(sequence===requestSeq.current)setError(getApiErrorMessage(e));}
    finally{if(sequence===requestSeq.current)setLoadingId("");}
  }
  function closeSale(){requestSeq.current++;setOpenedId("");setLoadingId("");setReceipt(null);}
  function toggleSale(id:string){if(openedId===id)closeSale();else void showSale(id);}
  async function addScannedProduct(){if(!query.trim()||!location)return;try{const result=await inventoryGet("/api/sales/products",{search:query.trim(),location_id:location});const rows=Array.isArray(result.data)?result.data:[];const exact=rows.filter(p=>p.exact_code_match===true);if(exact.length!==1){setProducts(rows);setError(exact.length>1?"More than one product matches this code. Choose the correct product.":"No exact barcode or SKU match. Choose a result below.");return;}await cartRef.current?.addProduct(exact[0]!);setError("");setQuery("");setProducts([]);}catch(e){setError(getApiErrorMessage(e));}}
  return <main className="space-y-6 p-4 md:p-6"><style>{`.sale-print-receipt{display:none}@media print{body *{visibility:hidden!important}.sale-print-receipt,.sale-print-receipt *{visibility:visible!important}.sale-print-receipt{display:block!important;position:absolute;left:0;top:0;width:72mm;color:#000;background:#fff;font:12px Arial,sans-serif}.sale-print-receipt h1{text-align:center;font-size:17px;font-weight:bold}.sale-print-receipt p{margin:3px 0;line-height:1.3}.sale-print-receipt span{float:right}.sale-print-receipt hr{border:0;border-top:1px dashed #000;margin:7px 0}.sale-print-receipt .thank-you{text-align:center}@page{margin:5mm}}`}</style>{active==="invoices"&&receipt&&<SaleReceiptPrint sale={receipt} pharmacy={shop}/>}<div><h1 className="text-2xl font-bold">Sales and POS</h1><p className="text-sm text-slate-600">Make sales, manage customers and find invoices for returns.</p></div>
    <nav aria-label="Sales sections" className="flex flex-wrap gap-2">{([["pos","Point of sale"],["invoices","Sales & returns"],["customers","Customers"],["dues","Customer dues"],["reports","Reports"]] as const).map(([section,label])=><button type="button" key={section} aria-pressed={active===section} onClick={()=>{setError("");setActive(section);}} className={`rounded-lg border px-4 py-2 text-sm font-medium ${active===section?"border-emerald-700 bg-emerald-700 text-white":"bg-white hover:bg-emerald-50"}`}>{label}</button>)}</nav>
    {error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div hidden={active!=="pos"} className="space-y-6"><section className="space-y-3 rounded-xl border bg-white p-5"><h2 className="font-semibold">Selling location</h2><p className="text-sm text-slate-600">The default is selected automatically. Change it here when you need to sell from another location; your choice applies to this session.</p><select aria-label="Selling location" className="min-w-52 rounded-md border p-2" value={location} onChange={e=>{setLocation(e.target.value);setProducts([]);}}><option value="">Select a location</option>{locations.map(l=><option key={str(l.id)} value={str(l.id)}>{str(l.name)}</option>)}</select><p className="text-sm">Default: {str(settings?.selling_location_name)||"Not configured"}</p></section>
    <section id="pos" className="scroll-mt-5 space-y-3 rounded-xl border bg-white p-5"><h2 className="font-semibold">Point of sale</h2><Input value={query} onChange={e=>{setQuery(e.target.value);setProducts([]);}} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void addScannedProduct();}}} placeholder="Search product, generic name, brand, SKU or barcode" /><p className="text-xs text-slate-500">Scan a barcode or enter an exact SKU and press Enter to add it.</p><PosCart ref={cartRef} key={location} location={location} products={products} onComplete={id=>{setActive("invoices");setSalesSearch("");setPage(1);void showSale(id,true);}} /></section></div>
    {active==="dues"&&<CustomerDues pharmacy={shop}/>}
    <div hidden={active!=="invoices"} className="space-y-6"><section id="invoices" className="space-y-4 rounded-xl border bg-white p-4 sm:p-5"><div><h2 className="text-lg font-semibold">Sales history</h2><p className="mt-1 text-sm text-slate-600">Select a sale to view its receipt, payments and returns.</p></div><Input aria-label="Search sales by invoice or customer" value={salesSearch} onChange={e=>{closeSale();setSalesSearch(e.target.value);setPage(1);}} placeholder="Search invoice or customer"/>
      <div className="space-y-2">{salesLoading?<p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">Loading sales...</p>:sales.length?sales.map(s=>{const id=str(s.id);const expanded=openedId===id;return <article key={id} className="overflow-hidden rounded-xl border border-slate-200"><button type="button" aria-expanded={expanded} aria-controls={"sale-details-"+id} onClick={()=>toggleSale(id)} className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-slate-50 sm:p-4"><span className="hidden rounded-lg bg-emerald-50 p-2 text-emerald-700 sm:block"><ReceiptText className="size-5"/></span><span className="min-w-0 flex-1"><span className="block break-all text-sm font-semibold text-slate-900">{str(s.invoice_number)}</span><span className="mt-1 block text-xs text-slate-500">{formatSaleDate(s.sale_date)} - {str(s.customer_name)||"Walk-in customer"}</span></span><span className="text-right"><span className="block text-sm font-semibold text-slate-900">{formatMoney(s.grand_total)}</span><span className="mt-1 block text-xs capitalize text-slate-500">{str(s.status).toLowerCase().replaceAll("_"," ")}</span></span><ChevronDown aria-hidden="true" className={"size-5 shrink-0 text-slate-400 transition-transform "+(expanded?"rotate-180":"")}/></button>{active==="invoices"&&expanded&&<div id={"sale-details-"+id} className="border-t">{loadingId===id?<p className="bg-slate-50 p-4 text-sm text-slate-600">Loading invoice details...</p>:receipt&&str(receipt.id)===id?<SaleInvoiceDetails key={id} receipt={receipt} onRefresh={()=>void showSale(id)}/>:<p className="p-4 text-sm text-slate-500">Invoice details could not be loaded. Close and try again.</p>}</div>}</article>}):<p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">No sales found.</p>}</div>
      <div className="flex items-center justify-between gap-3 border-t pt-4 text-sm"><button type="button" disabled={page===1} onClick={()=>{closeSale();setPage(p=>p-1);}} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button><span className="text-slate-600">Page {page}</span><button type="button" disabled={!hasNext} onClick={()=>{closeSale();setPage(p=>p+1);}} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button></div></section>{settings&&<ReturnPolicy key={str(settings.return_window_days)} days={Number(settings.return_window_days??7)} onSaved={days=>setSettings(current=>current?{...current,return_window_days:days}:current)}/>}</div>
    <div hidden={active!=="reports"} className="space-y-4"><section className="rounded-xl border bg-white p-4 sm:p-5"><h2 className="text-lg font-semibold">Sales reports</h2><p className="mt-1 text-sm text-slate-600">Review sales, payments, returns and product performance for a date range.</p><div className="mt-4 flex flex-wrap gap-3"><label className="text-sm font-medium">From<Input type="date" value={from} onChange={e=>{setReport(null);setFrom(e.target.value);}}/></label><label className="text-sm font-medium">To<Input type="date" value={to} onChange={e=>{setReport(null);setTo(e.target.value);}}/></label></div>{from&&to&&from>to&&<p className="mt-2 text-sm text-red-700">The start date must be on or before the end date.</p>}</section>{report?<SalesReport report={report}/>:<p className="rounded-xl border bg-white p-5 text-sm text-slate-500">{!from||!to||from>to?"Choose a valid date range.":"Loading report..."}</p>}</div>
    <div hidden={active!=="customers"}><CustomerDirectory key={active==="customers"?"visible":"hidden"}/></div>
  </main>;
}

