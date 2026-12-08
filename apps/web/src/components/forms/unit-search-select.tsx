"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";

type Option = {value:string;label:string};
type Props = {value:string;onChange:(value:string)=>void;options:Option[];label:string;allowClear?:boolean};

export default function UnitSearchSelect({value,onChange,options,label,allowClear=false}:Props){
  const id=useId();const root=useRef<HTMLDivElement>(null);const popup=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false);const [query,setQuery]=useState("");const [highlight,setHighlight]=useState(0);
  const [position,setPosition]=useState<{left:number;top:number;width:number;maxHeight:number}|null>(null);
  const selected=options.find(option=>option.value===value);
  const results=options.filter(option=>option.label.toLowerCase().includes(query.trim().toLowerCase()));
  useEffect(()=>{if(!open)return;const place=()=>{const rect=root.current?.getBoundingClientRect();if(!rect)return;const below=window.innerHeight-rect.bottom-12;const above=rect.top-12;const upwards=below<180&&above>below;const maxHeight=Math.max(80,Math.min(280,upwards?above:below));const width=Math.min(Math.max(rect.width,240),window.innerWidth-16);setPosition({left:Math.max(8,Math.min(rect.left,window.innerWidth-width-8)),top:upwards?rect.top-maxHeight-4:rect.bottom+4,width,maxHeight});};const outside=(event:PointerEvent)=>{const target=event.target as Node;if(!root.current?.contains(target)&&!popup.current?.contains(target))setOpen(false);};place();window.addEventListener("resize",place);window.addEventListener("scroll",place,true);document.addEventListener("pointerdown",outside);return()=>{window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true);document.removeEventListener("pointerdown",outside);};},[open]);
  function choose(option:Option){onChange(option.value);setOpen(false);setQuery("");}
  function keyDown(event:KeyboardEvent<HTMLInputElement>){if(event.key==="Escape"){setOpen(false);return;}if(event.key==="ArrowDown"){event.preventDefault();setOpen(true);setHighlight(current=>Math.min(current+1,Math.max(0,results.length-1)));}if(event.key==="ArrowUp"){event.preventDefault();setHighlight(current=>Math.max(current-1,0));}if(event.key==="Enter"&&open){event.preventDefault();if(results[highlight])choose(results[highlight]);}}
  return <div ref={root} className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400"/><input aria-label={label} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open&&results[highlight]?`${id}-option-${highlight}`:undefined} autoComplete="off" className="w-full rounded-lg border border-gray-300 bg-white py-2.5 pl-9 pr-9 text-sm text-gray-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" value={open?query:selected?.label??""} placeholder={open||!selected?"Search units by name or code...":undefined} onFocus={()=>{setQuery("");setHighlight(0);setOpen(true);}} onChange={event=>{setQuery(event.target.value);setHighlight(0);setOpen(true);}} onKeyDown={keyDown}/>{allowClear&&value&&<button type="button" aria-label={`Clear ${label.toLowerCase()}`} className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-500" onClick={()=>{onChange("");setQuery("");setOpen(false);}}><X size={15}/></button>}
    {open&&position&&createPortal(<div ref={popup} id={`${id}-list`} role="listbox" aria-label={`${label} options`} className="fixed z-100 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 text-gray-900 shadow-xl" style={{left:position.left,top:position.top,width:position.width,maxHeight:position.maxHeight}}>{results.length===0?<p className="px-3 py-3 text-sm text-gray-500">No matching units.</p>:results.map((option,index)=><button type="button" role="option" aria-selected={option.value===value} id={`${id}-option-${index}`} key={option.value} onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setHighlight(index)} onClick={()=>choose(option)} className={`block w-full rounded-md px-3 py-2 text-left text-sm ${highlight===index?"bg-emerald-50 text-emerald-800":"hover:bg-gray-50"}`}>{option.label}</button>)}</div>,document.body)}
  </div>;
}
