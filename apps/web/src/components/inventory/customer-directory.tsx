"use client";

import {useEffect,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {inventoryGet,inventoryMutate,type InventoryRow} from "@/lib/inventory/api";
import {getApiErrorMessage} from "@/lib/api/handle-api-error";

const text=(value:unknown)=>value==null?"":String(value);
export function CustomerDirectory(){
  const [search,setSearch]=useState("");const [customers,setCustomers]=useState<InventoryRow[]>([]);
  const [name,setName]=useState("");const [phone,setPhone]=useState("");const [address,setAddress]=useState("");
  const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [message,setMessage]=useState("");const [revision,setRevision]=useState(0);
  useEffect(()=>{let active=true;const timer=setTimeout(()=>{inventoryGet("/api/sales/customers",{search:search.trim()}).then(result=>{if(active)setCustomers(Array.isArray(result.data)?result.data:[]);}).catch(e=>{if(active)setError(getApiErrorMessage(e));});},250);return()=>{active=false;clearTimeout(timer);};},[search,revision]);
  async function create(){
    if(!name.trim()){setError("Enter the customer's name.");return;}
    setBusy(true);setError("");setMessage("");try{await inventoryMutate("/api/sales/customers","POST",{full_name:name.trim(),phone:phone.trim()||null,address:address.trim()||null});setName("");setPhone("");setAddress("");setSearch("");setRevision(value=>value+1);setMessage("Customer added. They can now be selected at checkout.");}catch(e){setError(getApiErrorMessage(e));}finally{setBusy(false);}
  }
  return <section id="customers" className="scroll-mt-5 space-y-4 rounded-xl border bg-white p-5"><div><h2 className="text-lg font-semibold">Customers</h2><p className="text-sm text-slate-600">Find a customer or add one before a sale. Select them in the cart to record a due.</p></div>
    {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}{message&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
    <div className="grid gap-5 lg:grid-cols-2"><div className="space-y-3"><label className="block text-sm font-medium">Search by name or phone<Input className="mt-1" placeholder="Search customers" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="max-h-72 space-y-2 overflow-y-auto">{customers.length?customers.map(c=><div key={text(c.id)} className="rounded-lg border p-3"><p className="font-medium">{text(c.full_name)}</p><p className="text-sm text-slate-600">{text(c.phone)||"No phone"}{c.address?` · ${text(c.address)}`:""}</p></div>):<p className="text-sm text-slate-500">No matching customers.</p>}</div><p className="text-xs text-slate-500">Showing up to 100 active customers.</p></div>
      <div className="space-y-3 rounded-lg bg-slate-50 p-4"><h3 className="font-semibold">Add customer</h3><label className="block text-sm">Name *<Input className="mt-1" value={name} onChange={e=>setName(e.target.value)} maxLength={200}/></label><label className="block text-sm">Phone<Input className="mt-1" type="tel" value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30}/></label><label className="block text-sm">Address<Input className="mt-1" value={address} onChange={e=>setAddress(e.target.value)} maxLength={1000}/></label><Button type="button" disabled={busy||!name.trim()} onClick={()=>void create()}>{busy?"Adding…":"Add customer"}</Button></div></div>
  </section>;
}
