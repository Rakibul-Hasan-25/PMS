import * as repo from "../repositories/inventory-serial-count.repository.js";
import type {
  CreateSerialCountInput,
  SerialCountItemInput,
} from "../validators/inventory-serial-count.validator.js";
export class SerialCountError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
  }
}
async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const e = error as { message?: string; code?: string };
    const errors: Record<string, [string, number]> = {
      SERIAL_COUNT_NOT_FOUND: ["Serial count not found.", 404],
      SERIAL_COUNT_ITEM_NOT_FOUND: [
        "Serial is not in this count. Use serial reconciliation for unexpected serials.",
        404,
      ],
      SERIAL_COUNT_INVALID_STATUS: [
        "This action is not allowed in the current count state.",
        409,
      ],
      SERIAL_COUNT_LOCATION_INVALID: [
        "Location is inactive or unavailable.",
        400,
      ],
      SERIAL_COUNT_VARIANT_INVALID: [
        "A selected product is unavailable or not serial-tracked.",
        400,
      ],
      SERIAL_COUNT_BALANCE_MISMATCH: [
        "Available serials do not match the stock balance; investigate before counting.",
        409,
      ],
      SERIAL_COUNT_UNCONFIRMED: [
        "Confirm every serial as present or missing before submission.",
        409,
      ],
      SERIAL_COUNT_STALE: [
        "Stock changed since the snapshot. Restart and recount.",
        409,
      ],
      SERIAL_COUNT_EMPTY: ["A count must include at least one variant.", 400],
    };
    const m = e.message ? errors[e.message] : undefined;
    if (m) throw new SerialCountError(m[0], m[1]);
    if (e.message?.includes("Insufficient available stock"))
      throw new SerialCountError(
        "Insufficient available stock to post missing serials.",
        409,
      );
    if (e.code === "23503" || e.code === "22P02")
      throw new SerialCountError("Invalid referenced record.", 400);
    throw error;
  }
}
export const create = (input: CreateSerialCountInput, user: string) =>
  run(() => repo.create(input, user));
export const get = (id: string) => run(() => repo.get(id));
export const list = (status: string | undefined, page: number, limit: number) =>
  run(() => repo.list(status, page, limit));
export const start = (id: string, user: string) =>
  run(() => repo.start(id, user));
export const observe = (
  id: string,
  itemId: string,
  input: SerialCountItemInput,
  user: string,
) => run(() => repo.observe(id, itemId, input, user));
export const transition = (
  id: string,
  action: "submit" | "approve" | "reject" | "cancel",
  user: string,
  reason?: string,
) => run(() => repo.transition(id, action, user, reason));
export const post = (id: string, user: string) =>
  run(() => repo.post(id, user));
