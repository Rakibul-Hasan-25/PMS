"use client";
import {useState} from "react";
import {Input} from "@/components/ui/input";
import {Button} from "@/components/ui/button";
import {inventoryMutate} from "@/lib/inventory/api";
import {getApiErrorMessage} from "@/lib/api/handle-api-error";

export function ReturnPolicy({days,onSaved}:{days:number;onSaved:(days:number)=>void}){
  const [value,setValue]=useState(String(days));const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");
  async function save(){const next=Number(value);if(!/^\d+$/.test(value)||!Number.isInteger(next)||next<0||next>3650){setError("Enter a whole number from 0 to 3650.");return;}setBusy(true);setError("");setMessage("");try{await inventoryMutate("/api/sales/settings/return-policy","PATCH",{return_window_days:next});onSaved(next);setMessage("Return policy updated.");}catch(e){setError(getApiErrorMessage(e));}finally{setBusy(false);}}
  return <section className="space-y-3 rounded-xl border bg-white p-5"><h2 className="font-semibold">Return policy</h2><p className="text-sm text-slate-600">Returns are accepted through the selected number of calendar days after the sale date, using Bangladesh time. A permitted user can change the policy.</p><div className="flex items-end gap-2"><label className="text-sm">Return window in days<Input type="number" min="0" max="3650" step="1" className="mt-1 w-32" value={value} onChange={e=>setValue(e.target.value)}/></label><Button disabled={busy} onClick={()=>void save()}>{busy?"Saving…":"Save policy"}</Button></div>{error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{message&&<p role="status" className="text-sm text-emerald-700">{message}</p>}</section>;
}
