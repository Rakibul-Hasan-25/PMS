"use client";

import {useEffect,useRef,useState} from "react";
import {ChevronDown,WalletCards} from "lucide-react";
import {inventoryGet,type InventoryRow} from "@/lib/inventory/api";
import {getApiErrorMessage} from "@/lib/api/handle-api-error";
import {Input} from "@/components/ui/input";
import {DuePaymentForm} from "@/components/inventory/due-payment-form";
import {SaleReceiptPrint} from "@/components/inventory/sale-receipt-print";
import {DuePaymentHistory} from "@/components/inventory/due-payment-history";

const text=(value:unknown)=>value==null?"":String(value);
function money(value:unknown){const [whole="0",fraction=""]=text(value??"0").split(".");return "\u09f3"+whole.replace(/\B(?=(\d{3})+(?!\d))/g,",")+"."+fraction.replace(/0+$/,"").padEnd(2,"0");}
function date(value:unknown){const parsed=new Date(text(value));return Number.isNaN(parsed.getTime())?"Date unavailable":new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Dhaka",dateStyle:"medium"}).format(parsed);}

export function CustomerDues({pharmacy}:{pharmacy:InventoryRow|null}){
  const [rows,setRows]=useState<InventoryRow[]>([]);
  const [search,setSearch]=useState("");
  const [loading,setLoading]=useState(true);
  const [page,setPage]=useState(1);
  const [hasNext,setHasNext]=useState(false);
  const [reload,setReload]=useState(0);
  const [selected,setSelected]=useState("");
  const [detail,setDetail]=useState<InventoryRow|null>(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const sequence=useRef(0);

  useEffect(()=>{
    let live=true;
    const timer=setTimeout(()=>{
      setLoading(true);
      inventoryGet("/api/sales/dues",{search,page}).then(result=>{
        if(!live)return;
        const next=Array.isArray(result.data)?result.data:[];
        if(next.length===0&&page>1){setPage(page-1);return;}
        setRows(next);setHasNext(Boolean((result.pagination as unknown as {hasNextPage?:boolean}|undefined)?.hasNextPage));
      }).catch(e=>{if(live){setRows([]);setHasNext(false);setError(getApiErrorMessage(e));}}).finally(()=>{if(live)setLoading(false);});
    },250);
    return()=>{live=false;clearTimeout(timer);};
  },[search,page,reload]);
  useEffect(()=>{const requestSequence=sequence;return()=>{requestSequence.current++;};},[]);

  async function open(id:string, refresh=false){
    const current=++sequence.current;
    setSelected(id);setDetailLoading(true);setError("");setNotice("");
    if(!refresh)setDetail(null);
    try{
      const invoice=await inventoryGet(`/api/sales/${encodeURIComponent(id)}`);
      if(current!==sequence.current)return;
      if(!invoice?.data||Array.isArray(invoice.data))throw new Error("Unable to load this invoice.");
      setDetail(invoice.data);
      if(refresh){setReload(value=>value+1);if(Number(invoice.data.due_amount)<=0)setNotice("Payment saved. This invoice has no remaining due.");}
    }catch(e){if(current===sequence.current)setError(getApiErrorMessage(e));}
    finally{if(current===sequence.current)setDetailLoading(false);}
  }
  function close(){sequence.current++;setSelected("");setDetail(null);setDetailLoading(false);setError("");setNotice("");}
  const term=search.trim().toLowerCase();
  const filtered=rows;
  const selectedVisible=filtered.some(row=>text(row.id)===selected);
  const detailPanel=selected&&<div className="space-y-4 bg-slate-50 p-4 sm:p-5">{detailLoading?<p className="text-sm text-slate-600">Loading payment details...</p>:detail?<><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">Payment details</h3><p className="mt-1 break-all text-sm text-slate-600">{text(detail.invoice_number)}</p><p className="mt-1 text-sm text-slate-600">{text(detail.customer_name)||"Customer"} - {date(detail.sale_date)}</p></div><div className="rounded-lg bg-white px-4 py-2 text-right"><p className="text-xs text-slate-500">Remaining due</p><p className="text-lg font-semibold text-emerald-800">{money(detail.due_amount)}</p><button type="button" onClick={()=>window.print()} className="mt-2 text-sm font-medium text-emerald-700 underline">Print updated receipt</button></div></div>{notice&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}<DuePaymentHistory saleId={selected} payments={Array.isArray(detail.due_payments)?detail.due_payments as InventoryRow[]:[]} onSaved={()=>void open(selected,true)}/>{Number(detail.due_amount)>0&&<DuePaymentForm saleId={selected} due={detail.due_amount} onSaved={()=>void open(selected,true)}/>}</>:<p className="text-sm text-slate-600">Payment details could not be loaded. Close and try again.</p>}</div>;
  return <section className="space-y-4 rounded-xl border bg-white p-4 sm:p-5">{detail&&<SaleReceiptPrint sale={detail} pharmacy={pharmacy}/>}<div><h2 className="text-lg font-semibold">Customer dues</h2><p className="mt-1 text-sm text-slate-600">Find an outstanding invoice to collect a payment or review its payment history.</p></div><Input aria-label="Search customer dues" maxLength={100} value={search} onChange={event=>{setLoading(true);setSearch(event.target.value);setPage(1);close();}} placeholder="Search customer, phone or invoice"/><p className="text-xs text-slate-500">Search all outstanding invoices by customer, phone number, or invoice. Oldest invoices appear first.</p>{error&&<p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {loading?<p className="rounded-lg bg-slate-50 p-5 text-sm text-slate-600">Loading outstanding invoices...</p>:filtered.length?<div className="space-y-2">{filtered.map(row=>{const id=text(row.id);const expanded=id===selected;return <article key={id} className="overflow-hidden rounded-xl border border-slate-200"><button type="button" aria-expanded={expanded} aria-controls={"due-details-"+id} onClick={()=>expanded?close():void open(id)} className="flex w-full items-center gap-3 p-3 text-left hover:bg-slate-50 sm:p-4"><span className="hidden rounded-lg bg-amber-50 p-2 text-amber-700 sm:block"><WalletCards className="size-5"/></span><span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">{text(row.customer_name)}</span><span className="mt-1 block break-all text-xs text-slate-500">{text(row.invoice_number)} - {date(row.sale_date)}{row.phone?" - "+text(row.phone):""}</span></span><span className="text-right"><span className="block text-sm font-semibold text-amber-800">{money(row.due)}</span><span className="text-xs text-slate-500">Due</span></span><ChevronDown aria-hidden="true" className={"size-5 shrink-0 text-slate-400 transition-transform "+(expanded?"rotate-180":"")}/></button>{expanded&&<div id={"due-details-"+id} className="border-t">{detailPanel}</div>}</article>;})}</div>:<p className="rounded-lg bg-slate-50 p-5 text-center text-sm text-slate-500">{term?"No matching outstanding invoices.":"No outstanding invoices."}</p>}
    <div className="flex items-center justify-between gap-3 border-t pt-4 text-sm"><button type="button" disabled={loading||page===1} onClick={()=>{close();setLoading(true);setPage(value=>value-1);}} className="rounded-lg border px-3 py-2 disabled:opacity-40">Previous</button><span className="text-slate-600">Page {page}</span><button type="button" disabled={loading||!hasNext} onClick={()=>{close();setLoading(true);setPage(value=>value+1);}} className="rounded-lg border px-3 py-2 disabled:opacity-40">Next</button></div>
    {selected&&!selectedVisible&&detail&&<div className="overflow-hidden rounded-xl border"><div className="flex items-center justify-between border-b p-3 text-sm"><span>Selected invoice</span><button type="button" onClick={close} className="font-medium text-emerald-700">Close</button></div>{detailPanel}</div>}
  </section>;
}
