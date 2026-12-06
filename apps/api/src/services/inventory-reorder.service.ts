import * as repository from "../repositories/inventory-reorder.repository.js";
import type { ReorderListQuery, UpsertReorderInput } from "../validators/inventory-reorder.validator.js";

export class ReorderError extends Error {
  constructor(message:string, public readonly statusCode:number) { super(message); }
}
async function run<T>(fn:()=>Promise<T>):Promise<T> {
  try { return await fn(); } catch (error) {
    const e=error as {code?:string;message?:string};
    if (e.message === "REORDER_VARIANT_INVALID") throw new ReorderError("Product variant must be active and have a base unit.",400);
    if (e.message === "REORDER_LOCATION_INVALID") throw new ReorderError("Location must be active.",400);
    if (e.code === "23503") throw new ReorderError("A referenced record is invalid.",400);
    if (e.code === "23514" || e.code === "22003") throw new ReorderError("Reorder quantities are invalid.",400);
    throw error;
  }
}
export const list = (query:ReorderListQuery) => run(() => repository.list(query));
export const upsert = (variantId:string,locationId:string,input:UpsertReorderInput,userId:string) => run(() => repository.upsert(variantId,locationId,input,userId));
export const remove = (variantId:string,locationId:string,userId:string) => run(() => repository.remove(variantId,locationId,userId));
