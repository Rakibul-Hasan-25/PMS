"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { inventoryGet } from "@/lib/inventory/api";

type ProductOption = { id:string; name:string };
type Props = { value:string; onChange:(id:string)=>void; label?:string; optional?:boolean };

export function InventoryProductPicker({value,onChange,label="Product",optional=false}:Props) {
  const id=useId();
  const container=useRef<HTMLDivElement>(null);
  const popup=useRef<HTMLDivElement>(null);
  const [selected,setSelected]=useState<ProductOption|null>(null);
  const [query,setQuery]=useState("");
  const [open,setOpen]=useState(false);
  const [options,setOptions]=useState<ProductOption[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [highlight,setHighlight]=useState(0);
  const [position,setPosition]=useState<{left:number;top:number;width:number;maxHeight:number}|null>(null);

  useEffect(()=>{
    if(!open)return;
    let active=true;
    const timer=window.setTimeout(async()=>{
      setLoading(true);setError("");
      try {const response=await inventoryGet("/api/products",{search:query.trim(),limit:100,page:1,status:"active"});if(active){if(!Array.isArray(response.data))throw new Error("Unexpected product response.");setOptions(response.data.map(row=>({id:String(row.id),name:String(row.name)})));setHighlight(0);}}
      catch {if(active){setOptions([]);setError("Products could not be loaded. Please try again.");}}
      finally {if(active)setLoading(false);}
    },250);
    return()=>{active=false;window.clearTimeout(timer);};
  },[open,query]);

  useEffect(()=>{
    if(!open)return;
    const place=()=>{const rect=container.current?.getBoundingClientRect();if(!rect)return;const below=window.innerHeight-rect.bottom-12;const above=rect.top-12;const showAbove=below<180&&above>below;const maxHeight=Math.max(80,Math.min(320,showAbove?above:below));setPosition({left:Math.max(8,Math.min(rect.left,window.innerWidth-Math.min(Math.max(rect.width,280),window.innerWidth-16)-8)),top:showAbove?rect.top-maxHeight-4:rect.bottom+4,width:Math.min(Math.max(rect.width,280),window.innerWidth-16),maxHeight});};
    const outside=(event:PointerEvent)=>{const target=event.target as Node;if(!container.current?.contains(target)&&!popup.current?.contains(target))setOpen(false);};
    place();window.addEventListener("resize",place);window.addEventListener("scroll",place,true);document.addEventListener("pointerdown",outside);
    return()=>{window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true);document.removeEventListener("pointerdown",outside);};
  },[open]);

  function choose(option:ProductOption){setSelected(option);setQuery("");setOpen(false);onChange(option.id);}
  function clear(){setSelected(null);setQuery("");setOptions([]);setLoading(true);onChange("");setOpen(true);container.current?.querySelector("input")?.focus();}
  function onKeyDown(event:KeyboardEvent<HTMLInputElement>){
    if(event.key==="Escape"){setOpen(false);return;}
    if(event.key==="ArrowDown"){event.preventDefault();setOpen(true);setHighlight(current=>Math.min(current+1,Math.max(0,options.length-1)));}
    if(event.key==="ArrowUp"){event.preventDefault();setHighlight(current=>Math.max(current-1,0));}
    if(event.key==="Enter"&&open){event.preventDefault();if(options[highlight]&&!loading)choose(options[highlight]);}
  }

  return <div ref={container} className="relative min-w-0">
    <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}{optional?" (optional)":""}</label>
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/><Input id={id} className="pl-9 pr-9" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open&&options[highlight]?`${id}-option-${highlight}`:undefined} autoComplete="off" value={value&&selected?.id===value?selected.name:query} placeholder="Search name, SKU or barcode" onFocus={()=>{if(value){setQuery("");}setLoading(true);setOpen(true);}} onChange={event=>{if(value){setSelected(null);onChange("");}setOptions([]);setLoading(true);setQuery(event.target.value);setOpen(true);}} onKeyDown={onKeyDown}/>{(value||query)&&<button type="button" onClick={clear} aria-label="Clear product" className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"><X className="size-4"/></button>}</div>
    {open&&position&&createPortal(<div ref={popup} id={`${id}-list`} role="listbox" aria-label={`${label} results`} className="fixed z-100 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-xl" style={{left:position.left,top:position.top,width:position.width,maxHeight:position.maxHeight}}>{loading?<p className="px-3 py-3 text-sm text-muted-foreground">Searching products…</p>:error?<p role="status" className="px-3 py-3 text-sm text-destructive">{error}</p>:options.length===0?<p className="px-3 py-3 text-sm text-muted-foreground">No matching products found.</p>:<>{options.map((option,index)=><button key={option.id} id={`${id}-option-${index}`} type="button" role="option" aria-selected={index===highlight} onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setHighlight(index)} onClick={()=>choose(option)} className={`block w-full rounded-md px-3 py-2 text-left text-sm ${index===highlight?"bg-accent text-accent-foreground":"hover:bg-accent"}`}>{option.name}</button>)}<p className="border-t px-3 py-2 text-xs text-muted-foreground">Showing up to 100 matching products</p></>}</div>,document.body)}
  </div>;
}
