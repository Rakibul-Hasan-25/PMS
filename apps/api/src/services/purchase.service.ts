
import * as repo from "../repositories/purchase.repository.js";

import type {
  SupplierInput,
  PurchaseInput,
  PaymentInput,
} from "../validators/purchase.validator.js";

// ======================================================
// PURCHASE ERROR
// ======================================================

export class PurchaseError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
  }
}

// ======================================================
// CENTRALIZED ERROR HANDLING
// ======================================================

async function run<T>(
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const e = error as {
      message?: string;
      code?: string;
    };

    const known: Record<
      string,
      [string, number]
    > = {
      PURCHASE_COST_UNKNOWN: [
        "Classify recoverable tax before receiving this purchase.",
        400,
      ],
      PURCHASE_SELLING_PRICE_REQUIRED: ["Enter a selling price greater than zero for every purchase item before receiving.", 400],
      PURCHASE_SELLING_PRICE_TOO_SMALL: ["The selling price is too small for this unit conversion.", 400],
      PURCHASE_SELLING_PRICE_CONFLICT: ["Items for the same variant have different prices per base unit. Use a consistent selling price before receiving.", 400],

      SUPPLIER_INVALID_STATUS: [
        "Invalid supplier status.",
        409,
      ],

      SUPPLIER_ARCHIVE_BLOCKED: [
        "Supplier has unresolved purchases, payments or returns.",
        409,
      ],

      SUPPLIER_NOT_FOUND: [
        "Supplier not found.",
        404,
      ],

      PURCHASE_NOT_FOUND: [
        "Purchase not found.",
        404,
      ],
      PURCHASE_ITEM_NOT_FOUND: ["Purchase item not found.", 404],

      PURCHASE_INVALID_STATUS: [
        "This action is not allowed in the current purchase status.",
        409,
      ],

      PURCHASE_LOCATION_INVALID: [
        "Receiving location is invalid or inactive.",
        400,
      ],

      PURCHASE_SUPPLIER_INVALID: [
        "Supplier is invalid or inactive.",
        400,
      ],

      PURCHASE_UNIT_INVALID: [
        "Product or purchase unit is invalid or inactive.",
        400,
      ],

      PURCHASE_QUANTITY_INVALID: [
        "Quantity is fractional for this unit or conversion exceeds supported precision.",
        400,
      ],

      PURCHASE_BATCH_INVALID: [
        "Batch details do not match the product tracking policy.",
        400,
      ],

      PURCHASE_BATCH_CONFLICT: [
        "This batch number already exists with different manufacture or expiry dates.",
        409,
      ],

      PURCHASE_SERIAL_INVALID: [
        "Serial-tracked quantities require one distinct serial number per base unit.",
        400,
      ],

      PURCHASE_ITEM_UNAVAILABLE: [
        "A purchase item is unavailable or the purchase is empty.",
        409,
      ],

      PURCHASE_PAYMENT_KEY_CONFLICT: [
        "Payment idempotency key was already used for different data.",
        409,
      ],

      PURCHASE_PAYMENT_EXCEEDS_TOTAL: [
        "Payment would exceed the purchase total.",
        409,
      ],
    };

    const mapped = e.message
      ? known[e.message]
      : undefined;

    if (mapped) {
      throw new PurchaseError(
        mapped[0],
        mapped[1],
      );
    }

    // PostgreSQL unique constraint violation.

    if (e.code === "23505") {
      throw new PurchaseError(
        "A supplier code, invoice or serial number already exists.",
        409,
      );
    }

    // PostgreSQL data and constraint errors.

    if (
      e.code === "23503" ||
      e.code === "23514" ||
      e.code === "22003" ||
      e.code === "22P02"
    ) {
      throw new PurchaseError(
        "Invalid purchase data or reference.",
        400,
      );
    }

    // PostgreSQL raised exception.

    if (e.code === "P0001") {
      throw new PurchaseError(
        e.message ?? "Purchase validation failed.",
        400,
      );
    }

    throw error;
  }
}

// ======================================================
// SUPPLIER SERVICES
// ======================================================

export const listSuppliers = (
  search: string,
  page: number,
  limit: number,
) =>
  run(() =>
    repo.listSuppliers(
      search,
      page,
      limit,
    ),
  );

export const saveSupplier = (
  id: string | null,
  input: SupplierInput,
  user: string,
) =>
  run(() =>
    repo.saveSupplier(
      id,
      input,
      user,
    ),
  );

export const getSupplier = (
  id: string,
) =>
  run(() =>
    repo.getSupplier(id),
  );

export const listArchivedSuppliers = (
  search: string,
  page: number,
  limit: number,
) =>
  run(() =>
    repo.listArchivedSuppliers(
      search,
      page,
      limit,
    ),
  );

export const changeSupplierStatus = (
  id: string,
  action: repo.SupplierAction,
  user: string,
) =>
  run(() =>
    repo.changeSupplierStatus(
      id,
      action,
      user,
    ),
  );

export const getSupplierSummary = (
  id: string,
) =>
  run(() =>
    repo.getSupplierSummary(id),
  );

export const listSupplierHistory = (
  id: string,
  kind: "purchases" | "payments",
  search: string,
  page: number,
  limit: number,
) =>
  run(() =>
    repo.listSupplierHistory(
      id,
      kind,
      search,
      page,
      limit,
    ),
  );

// ======================================================
// PURCHASE SERVICES
// ======================================================

export const create = (
  input: PurchaseInput,
  user: string,
) =>
  run(() =>
    repo.create(
      input,
      user,
    ),
  );

export const list = (
  search: string,
  page: number,
  limit: number,
) =>
  run(() =>
    repo.list(
      search,
      page,
      limit,
    ),
  );

export const get = (
  id: string,
) =>
  run(() =>
    repo.get(id),
  );

export const receive = (
  id: string,
  user: string,
) =>
  run(() =>
    repo.receive(
      id,
      user,
    ),
  );

export const updateDraftSellingPrice=(id:string,itemId:string,price:string,user:string)=>run(()=>repo.updateDraftSellingPrice(id,itemId,price,user));

export const cancel = (
  id: string,
  user: string,
) =>
  run(() =>
    repo.cancel(
      id,
      user,
    ),
  );

// ======================================================
// PURCHASE PAYMENT SERVICES
// ======================================================

export const addPayment = (
  id: string,
  input: PaymentInput,
  user: string,
) =>
  run(() =>
    repo.addPayment(
      id,
      input,
      user,
    ),
  );
