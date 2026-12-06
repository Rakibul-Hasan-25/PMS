import * as repository from "../repositories/inventory-serial-reconciliation.repository.js";
import type { SerialReconciliationInput } from "../validators/inventory-serial-reconciliation.validator.js";

export class SerialReconciliationError extends Error {
  constructor(message:string,public readonly statusCode:number){super(message);}
}
async function run<T>(operation:()=>Promise<T>):Promise<T> {
  try{return await operation();}catch(error){
    const e=error as {message?:string;code?:string};
    const known:Record<string,[string,number]>={
      SERIAL_RECONCILIATION_KEY_CONFLICT:["This idempotency key was already used for a different reconciliation.",409],
      SERIAL_RECONCILIATION_LOCATION_INVALID:["The location is inactive or unavailable.",400],
      SERIAL_RECONCILIATION_SERIAL_NOT_FOUND:["Serial number not found.",404],
      SERIAL_RECONCILIATION_INVALID_STATUS:["The serial is not in the required status or location.",409],
    };
    const mapped=e.message ? known[e.message] : undefined;
    if(mapped) throw new SerialReconciliationError(mapped[0],mapped[1]);
    if(e.message?.includes("Insufficient available stock")) throw new SerialReconciliationError("Insufficient available stock for this serial reconciliation.",409);
    throw error;
  }
}
export const create=(input:SerialReconciliationInput,user:string)=>run(()=>repository.create(input,user));
export const list=(query:Parameters<typeof repository.list>[0])=>run(()=>repository.list(query));
