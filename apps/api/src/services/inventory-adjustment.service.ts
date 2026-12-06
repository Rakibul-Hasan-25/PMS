import * as repo from "../repositories/inventory-adjustment.repository.js";
import type { AdjustmentInput } from "../validators/inventory-adjustment.validator.js";
export class AdjustmentError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
  }
}
function translate(error: unknown): never {
  if (error instanceof AdjustmentError) throw error;
  const e = error as { code?: string; message?: string };
  const known: Record<string, [string, number]> = {
    ADJUSTMENT_NOT_FOUND: ["Adjustment not found.", 404],
    ADJUSTMENT_INVALID_STATUS: [
      "This action is not allowed in the current adjustment state.",
      409,
    ],
    ADJUSTMENT_EMPTY: ["An adjustment must contain at least one item.", 400],
    ADJUSTMENT_UNIT_INVALID: [
      "A product or its selected unit is unavailable.",
      400,
    ],
    ADJUSTMENT_LOCATION_INVALID: [
      "A selected location is inactive or unavailable.",
      400,
    ],
    INSUFFICIENT_AVAILABLE_STOCK: [
      "Not enough available stock to post this adjustment.",
      409,
    ],
  };
  const mapped = e.message ? known[e.message] : undefined;
  if (mapped) throw new AdjustmentError(mapped[0], mapped[1]);
  if (e.message?.includes("Insufficient available stock"))
    throw new AdjustmentError(
      "Not enough available stock to post this adjustment.",
      409,
    );
  if (e.message?.includes("Serial-tracked adjustments"))
    throw new AdjustmentError(
      "Serial-tracked products require serial reconciliation and are not supported in quantity adjustments.",
      400,
    );
  if (e.code === "23505")
    throw new AdjustmentError("A duplicate adjustment record exists.", 409);
  if (e.code === "23503" || e.code === "22P02" || e.code === "22003")
    throw new AdjustmentError(
      "An adjustment value or referenced record is invalid.",
      400,
    );
  if (e.code === "23514" || e.code === "P0001")
    throw new AdjustmentError(
      e.message ?? "Adjustment violates a data constraint.",
      409,
    );
  throw error;
}
async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    return translate(e);
  }
}
export const create = (input: AdjustmentInput, user: string) =>
  run(() => repo.createAdjustment(input, user));
export const replace = (id: string, input: AdjustmentInput, user: string) =>
  run(() => repo.replaceDraft(id, input, user));
export const list = (status: string | undefined, page: number, limit: number) =>
  run(() => repo.listAdjustments(status, page, limit));
export const get = (id: string) => run(() => repo.findAdjustment(id));
export const transition = (
  id: string,
  action: "submit" | "approve" | "reject" | "cancel",
  user: string,
  reason?: string,
) => run(() => repo.transitionAdjustment(id, action, user, reason));
export const post = (id: string, user: string) =>
  run(() => repo.postAdjustment(id, user));
