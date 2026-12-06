import * as repository from "../repositories/stock-transfer.repository.js";
import type { CreateTransferInput } from "../validators/inventory.validator.js";

export class TransferError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
  }
}

function translate(error: unknown): never {
  if (error instanceof TransferError) throw error;
  const e = error as { code?: string; message?: string; constraint?: string };
  const known: Record<string, [string, number]> = {
    TRANSFER_NOT_FOUND: ["Transfer not found.", 404],
    TRANSFER_UNIT_INVALID: [
      "The selected unit is not configured for this variant.",
      400,
    ],
    TRANSFER_INVALID_STATUS: [
      "This action is not allowed in the current transfer state.",
      409,
    ],
    TRANSFER_INSUFFICIENT_STOCK: [
      "There is not enough available stock at the source location.",
      409,
    ],
    INSUFFICIENT_AVAILABLE_STOCK: [
      "There is not enough available stock at the source location.",
      409,
    ],
    TRANSFER_SERIAL_UNAVAILABLE: [
      "A serial is no longer available at the source location.",
      409,
    ],
    TRANSFER_DUPLICATE_SERIAL: [
      "A serial cannot appear more than once in a transfer.",
      400,
    ],
    TRANSFER_LOCATION_INVALID: [
      "The source or destination location is inactive or unavailable.",
      409,
    ],
    TRANSFER_EMPTY: ["The transfer must contain at least one item.", 400],
  };
  const mapped = e.message ? known[e.message] : undefined;
  if (mapped) {
    const [message, status] = mapped;
    throw new TransferError(message, status);
  }
  if (e.code === "23505")
    throw new TransferError("A duplicate transfer record exists.", 409);
  if (e.code === "23503" || e.code === "22P02")
    throw new TransferError("A referenced record is invalid.", 400);
  if (e.code === "23514")
    throw new TransferError(
      "The transfer violates a stock or data constraint.",
      409,
    );
  if (e.code === "P0001")
    throw new TransferError(e.message ?? "Transfer cannot be processed.", 409);
  throw error;
}

async function run<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    return translate(error);
  }
}
export const create = (input: CreateTransferInput, user: string) =>
  run(() => repository.create(input, user));
export const get = (id: string) => run(() => repository.get(id));
export const list = (status: string | undefined, page: number, limit: number) =>
  run(() => repository.list(status, page, limit));
export const transition = (
  id: string,
  action: "submit" | "approve" | "reject" | "cancel",
  user: string,
  reason?: string,
) =>
  run(async () => {
    const result = await repository.transition(id, action, user, reason);
    if (!result) throw new TransferError("Transfer not found.", 404);
    return repository.get(id);
  });
export const dispatch = (id: string, user: string) =>
  run(() => repository.dispatch(id, user));
export const complete = (id: string, user: string) =>
  run(() => repository.complete(id, user));
