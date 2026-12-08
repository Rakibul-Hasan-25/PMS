
import { z } from "zod";

const uuid = z.string().uuid();

const decimal8 = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/);

const positive8 = decimal8.refine(
  (value) => /[1-9]/.test(value),
  "Must be positive.",
);

const decimal4 = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,4})?$/);

const date = z.iso.date();

const notes = z
  .string()
  .trim()
  .max(1000)
  .nullable()
  .optional();

// ======================================================
// SUPPLIER VALIDATION
// ======================================================

export const supplierSchema = z
  .object({
    name: z.string().trim().min(1).max(200),

    supplier_code: z
      .string()
      .trim()
      .min(1)
      .max(50)
      .nullable()
      .optional(),

    contact_person: z
      .string()
      .trim()
      .max(150)
      .nullable()
      .optional(),

    phone: z
      .string()
      .trim()
      .max(30)
      .nullable()
      .optional(),

    alternate_phone: z
      .string()
      .trim()
      .max(30)
      .nullable()
      .optional(),

    email: z.email().max(255).nullable().optional(),

    address: z
      .string()
      .trim()
      .max(1000)
      .nullable()
      .optional(),

    city: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .optional(),

    notes,
  })
  .strict();

// ======================================================
// PURCHASE VALIDATION
// ======================================================

export const purchaseSchema = z
  .object({
    supplier_id: uuid,

    location_id: uuid,

    supplier_invoice_number: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .nullable()
      .optional(),

    purchase_date: date.optional(),

    notes,

    items: z
      .array(
        z
          .object({
            product_variant_id: uuid,

            unit_id: uuid,

            quantity: positive8,

            unit_cost: decimal4,

            selling_price: decimal4.refine(value=>/[1-9]/.test(value), "Selling price must be greater than zero."),

            discount_amount: decimal4.default("0"),

            tax_amount: decimal4.default("0"),

            // Inventory acquisition costing
            recoverable_tax_amount: decimal4.optional(),

            allocated_freight_amount:
              decimal4.default("0"),

            allocated_other_cost:
              decimal4.default("0"),

            batch_number: z
              .string()
              .trim()
              .min(1)
              .max(150)
              .optional(),

            manufacture_date: date.optional(),

            expiry_date: date.optional(),

            serial_numbers: z
              .array(
                z.string().trim().min(1).max(200),
              )
              .max(500)
              .default([]),

            notes,
          })
          .strict(),
      )
      .min(1)
      .max(500),
  })
  .strict();

// ======================================================
// PURCHASE ID VALIDATION
// ======================================================

export const purchaseIdSchema = z.object({
  id: uuid,
});

export const purchaseItemIdSchema = z.object({id:uuid,itemId:uuid});
export const purchaseSellingPriceSchema = z.object({selling_price:decimal4.refine(value=>/[1-9]/.test(value),"Selling price must be greater than zero.")}).strict();

// ======================================================
// PAYMENT VALIDATION
// ======================================================

export const paymentSchema = z
  .object({
    payment_method: z.enum([
      "CASH",
      "BANK_TRANSFER",
      "CARD",
      "MOBILE_BANKING",
      "CHEQUE",
      "OTHER",
    ]),

    amount: decimal4.refine(
      (value) => /[1-9]/.test(value),
      "Must be positive.",
    ),

    payment_reference: z
      .string()
      .trim()
      .max(150)
      .nullable()
      .optional(),

    notes,

    idempotency_key: uuid,
  })
  .strict();

// ======================================================
// LIST AND PAGINATION
// ======================================================

export const listQuerySchema = z.object({
  search: z.string().trim().max(150).default(""),

  page: z.coerce
    .number()
    .int()
    .min(1)
    .default(1),

  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20),
});

// ======================================================
// TYPES
// ======================================================

export type SupplierInput = z.infer<
  typeof supplierSchema
>;

export type PurchaseInput = z.infer<
  typeof purchaseSchema
>;

export type PaymentInput = z.infer<
  typeof paymentSchema
>;
