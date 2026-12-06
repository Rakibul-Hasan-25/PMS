import * as repository from "../repositories/stock-count.repository.js";
import type { CreateStockCountInput, UpdateStockCountItemInput } from "../validators/stock-count.validator.js";

export class StockCountError extends Error {
  constructor(message: string, public readonly statusCode: number) { super(message); }
}

function translate(error: unknown): never {
  if (error instanceof StockCountError) throw error;
  const e = error as { code?: string; message?: string };
  const messages: Record<string, [string, number]> = {
    COUNT_NOT_FOUND: ["Stock count not found.", 404],
    COUNT_INVALID_STATUS: ["This action is not allowed in the current stock count state.", 409],
    COUNT_STALE: ["Stock changed since this count was captured. Restart the count and confirm the quantities before posting.", 409],
    COUNT_RECOUNT_REQUIRED: ["Confirm every counted quantity before submitting this count.", 409],
    COUNT_UNIT_INVALID: ["A selected unit is not configured for its product variant.", 400],
    COUNT_LOCATION_INVALID: ["A selected location is inactive or unavailable.", 400],
    COUNT_EMPTY: ["The stock count must contain at least one item.", 400],
    COUNT_ITEM_NOT_FOUND: ["Stock count item not found.", 404],
    INSUFFICIENT_AVAILABLE_STOCK: ["The counted quantity would reduce stock below the available amount.", 409],
  };
  const mapped = e.message ? messages[e.message] : undefined;
  if (mapped) throw new StockCountError(mapped[0], mapped[1]);
  if (e.code === "23505") throw new StockCountError("A stock count cannot contain the same product, location, and batch twice.", 409);
  if (e.code === "23503" || e.code === "22P02") throw new StockCountError("A referenced record is invalid.", 400);
  if (e.code === "23514") throw new StockCountError("The stock count violates a data or stock constraint.", 409);
  if (e.code === "P0001") throw new StockCountError(e.message ?? "Stock count cannot be processed.", 409);
  throw error;
}

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try { return await fn(); } catch (error) { return translate(error); }
}

export const create = (input: CreateStockCountInput, user: string) => run(() => repository.create(input, user));
export const get = (id: string) => run(() => repository.get(id));
export const list = (status: string | undefined, page: number, limit: number) => run(() => repository.list(status, page, limit));
export const transition = (id: string, action: "start" | "submit" | "approve" | "reject" | "cancel", user: string, reason?: string) => run(() => repository.transition(id, action, user, reason));
export const post = (id: string, user: string) => run(() => repository.post(id, user));
export const updateItem = (id: string, itemId: string, input: UpdateStockCountItemInput, user: string) => run(() => repository.updateItem(id, itemId, input, user));