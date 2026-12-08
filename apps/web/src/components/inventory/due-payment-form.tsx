"use client";
import {useState} from "react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {inventoryMutate} from "@/lib/inventory/api";
import {getApiErrorMessage} from "@/lib/api/handle-api-error";

export function DuePaymentForm({saleId,onSaved}:{saleId:string;onSaved:()=>void}){
  const [amount,setAmount]=useState("");const [method,setMethod]=useState("CASH");const [reference,setReference]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);const [key,setKey]=useState(()=>crypto.randomUUID());
  async function save(){setBusy(true);setError("");try{await inventoryMutate(`/api/sales/${encodeURIComponent(saleId)}/due-payments`,"POST",{idempotency_key:key,method,amount,...(reference.trim()?{reference:reference.trim()}:{})});setAmount("");setReference("");setKey(crypto.randomUUID());onSaved();}catch(e){setError(getApiErrorMessage(e));}finally{setBusy(false);}}
  return <div className="space-y-2 rounded-lg border p-3"><p className="font-medium">Collect due payment</p><label className="block text-sm">Method<select className="mt-1 block w-full rounded-md border p-2" value={method} onChange={e=>{setMethod(e.target.value);setKey(crypto.randomUUID());}}>{["CASH","CARD","MOBILE_BANKING","BANK_TRANSFER","CHEQUE","OTHER"].map(m=><option key={m} value={m}>{m.replaceAll("_"," ")}</option>)}</select></label><label className="block text-sm">Amount<Input type="number" min="0.0001" step="0.0001" value={amount} onChange={e=>{setAmount(e.target.value);setKey(crypto.randomUUID());}} /></label>{method!=="CASH"&&<label className="block text-sm">Reference (optional)<Input value={reference} onChange={e=>{setReference(e.target.value);setKey(crypto.randomUUID());}}/></label>}{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<Button disabled={busy||!amount} onClick={()=>void save()}>{busy?"Recording…":"Record payment"}</Button></div>;
}
