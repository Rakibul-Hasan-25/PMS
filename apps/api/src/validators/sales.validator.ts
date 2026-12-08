import {z} from "zod";

const uuid=z.string().uuid();
// Accept ordinary input such as .5, 08.00 or 8. while keeping decimal
// arithmetic exact; do not silently round meaningful extra decimal places.
const normalizeDecimal=(value:string)=>{
  const trimmed=value.trim();
  if(!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed))return trimmed;
  const [whole="",fraction=""]=trimmed.split(".");
  const normalizedWhole=(whole||"0").replace(/^0+(?=\d)/,"");
  const normalizedFraction=fraction.replace(/0+$/,"");
  return normalizedFraction?`${normalizedWhole}.${normalizedFraction}`:normalizedWhole;
};
const quantity=z.string().transform(normalizeDecimal).pipe(z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/, "Enter a valid quantity with up to eight decimal places.")).refine(v=>/[1-9]/.test(v),"Quantity must be greater than zero.");
const money=z.string().transform(normalizeDecimal).pipe(z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,4})?$/, "Enter a valid amount with up to four decimal places."));
const paymentMethod=z.enum(["CASH","CARD","BANK_TRANSFER","MOBILE_BANKING","CHEQUE","OTHER"]);
export const customerSchema=z.object({full_name:z.string().trim().min(1).max(200),phone:z.string().trim().min(1).max(30).nullable().optional(),address:z.string().trim().max(1000).nullable().optional()}).strict();
export const duePaymentSchema=z.object({idempotency_key:uuid,method:paymentMethod,amount:money.refine(v=>/[1-9]/.test(v)),reference:z.string().trim().max(150).optional()}).strict();
export const posSettingsSchema=z.object({selling_location_id:uuid}).strict();
export const returnSchema=z.object({
  idempotency_key:uuid,
  reason:z.string().trim().min(1).max(1000),
  settlement_method:z.enum(["CASH_REFUND","NO_REFUND"]),
  items:z.array(z.object({sale_item_id:uuid,disposition:z.enum(["RESTOCK","DAMAGED"]),allocations:z.array(z.object({allocation_id:uuid,base_quantity:quantity}).strict()).min(1).max(100)}).strict()).min(1).max(100),
}).strict().refine(v=>new Set(v.items.map(i=>i.sale_item_id)).size===v.items.length,{message:"Each sold item may appear only once."}).refine(v=>{const ids=v.items.flatMap(i=>i.allocations.map(a=>a.allocation_id));return new Set(ids).size===ids.length;},{message:"Each allocation may appear only once."});
export const checkoutSchema=z.object({
  idempotency_key:uuid,
  location_id:uuid,
  discount_amount:money.optional(),
  allow_due:z.boolean().optional(),
  items:z.array(z.object({product_variant_id:uuid,unit_id:uuid,quantity,expected_unit_price:money.refine(v=>/[1-9]/.test(v)),serial_ids:z.array(uuid).max(100).optional()}).strict()).min(1).max(100),
  payments:z.array(z.object({method:paymentMethod,amount:money.refine(v=>/[1-9]/.test(v)),reference:z.string().trim().max(150).optional()}).strict()).max(10),
  customer_id:uuid.nullable().optional(),
}).strict();
