"use client";
import {Input} from "@/components/ui/input";

export function DiscountEditor({subtotal,value,onChange}:{subtotal:number;value:string;onChange:(value:string)=>void}){
  const discount=Number(value||0);const valid=Number.isFinite(discount)&&discount>=0&&discount<=subtotal;
  return <div className="space-y-2 rounded-lg border bg-slate-50 p-3"><div className="flex justify-between text-sm"><span>Subtotal</span><span>৳{subtotal.toFixed(4)}</span></div><label className="block text-sm font-medium">Discount amount<Input className="mt-1" type="number" min="0" step="0.0001" value={value} onChange={e=>onChange(e.target.value)}/></label><p className="text-xs text-slate-600">Enter the discount for the entire sale. Applying a discount requires permission.</p>{!valid&&<p role="alert" className="text-sm text-red-700">Discount must be between zero and the subtotal.</p>}<div className="flex justify-between border-t pt-2 font-semibold"><span>Estimated total</span><span>৳{(valid?subtotal-discount:subtotal).toFixed(4)}</span></div></div>;
}
