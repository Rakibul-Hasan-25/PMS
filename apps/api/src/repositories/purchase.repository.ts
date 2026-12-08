
import { getPurchaseAcquisitionCosts } from "./inventory-valuation.repository.js";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";
import { createAuditLog } from "../services/audit-log.service.js";
import { setBaseSellingPrice } from "../services/product-selling-price.service.js";

import type {
  SupplierInput,
  PurchaseInput,
  PaymentInput,
} from "../validators/purchase.validator.js";

// ======================================================
// SUPPLIER MANAGEMENT
// ======================================================

export async function listSuppliers(
  search: string,
  page: number,
  limit: number,
) {
  const count = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM suppliers
     WHERE deleted_at IS NULL
       AND name ILIKE '%' || $1 || '%'`,
    [search],
  );

  const rows = await pool.query(
    `SELECT *
     FROM suppliers
     WHERE deleted_at IS NULL
       AND name ILIKE '%' || $1 || '%'
     ORDER BY name, id
     LIMIT $2 OFFSET $3`,
    [search, limit, (page - 1) * limit],
  );

  return {
    data: rows.rows,
    total: count.rows[0]?.total ?? 0,
  };
}

export async function saveSupplier(
  id: string | null,
  input: SupplierInput,
  user: string,
) {
  return withTransaction(async (c) => {
    const q = id
      ? `
        UPDATE suppliers
        SET name = $2,
            supplier_code = $3,
            contact_person = $4,
            phone = $5,
            email = $6,
            address = $7,
            city = $8,
            notes = $9,
            alternate_phone = $10,
            updated_at = NOW()
        WHERE id = $1
          AND deleted_at IS NULL
        RETURNING *
      `
      : `
        INSERT INTO suppliers (
          id,
          name,
          supplier_code,
          contact_person,
          phone,
          email,
          address,
          city,
          notes,
          alternate_phone
        )
        VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10
        )
        RETURNING *
      `;

    const key = id ?? randomUUID();

    const r = await c.query(q, [
      key,
      input.name,
      input.supplier_code ?? null,
      input.contact_person ?? null,
      input.phone ?? null,
      input.email ?? null,
      input.address ?? null,
      input.city ?? null,
      input.notes ?? null,
      input.alternate_phone ?? null,
    ]);

    if (!r.rowCount) {
      throw Error("SUPPLIER_NOT_FOUND");
    }

    await createAuditLog(c, {
      tableName: "suppliers",
      recordId: key,
      action: id ? "UPDATE" : "CREATE",
      performedBy: user,
      newValues: {
        name: input.name,
      },
    });

    return r.rows[0];
  });
}

// ======================================================
// PURCHASE HELPERS
// ======================================================

async function header(c: PoolClient, id: string) {
  const r = await c.query<{
    id: string;
    status: string;
    location_id: string;
    supplier_id: string;
    grand_total: string;
  }>(
    `
    SELECT
      id,
      status,
      location_id,
      supplier_id,
      grand_total
    FROM purchases
    WHERE id = $1
    FOR UPDATE
    `,
    [id],
  );

  if (!r.rows[0]) {
    throw Error("PURCHASE_NOT_FOUND");
  }

  return r.rows[0];
}

async function activeLocation(
  c: PoolClient,
  id: string,
) {
  const r = await c.query(
    `
    SELECT id
    FROM inventory_locations
    WHERE id = $1
      AND is_active
      AND deleted_at IS NULL
    FOR SHARE
    `,
    [id],
  );

  if (!r.rowCount) {
    throw Error("PURCHASE_LOCATION_INVALID");
  }
}

// ======================================================
// CREATE PURCHASE
// ======================================================

export async function create(
  input: PurchaseInput,
  user: string,
) {
  const id = await withTransaction(async (c) => {
    await activeLocation(c, input.location_id);

    const supplier = await c.query(
      `
      SELECT id
      FROM suppliers
      WHERE id = $1
        AND is_active
        AND deleted_at IS NULL
      FOR SHARE
      `,
      [input.supplier_id],
    );

    if (!supplier.rowCount) {
      throw Error("PURCHASE_SUPPLIER_INVALID");
    }

    const h = await c.query<{ id: string }>(
      `
      INSERT INTO purchases (
        purchase_number,
        supplier_id,
        location_id,
        supplier_invoice_number,
        purchase_date,
        notes,
        created_by
      )
      VALUES (
        $1,
        $2,
        $3,
        $4,
        COALESCE($5::date, CURRENT_DATE),
        $6,
        $7
      )
      RETURNING id
      `,
      [
        `PUR-${randomUUID()}`,
        input.supplier_id,
        input.location_id,
        input.supplier_invoice_number ?? null,
        input.purchase_date ?? null,
        input.notes ?? null,
        user,
      ],
    );

    const id = h.rows[0]!.id;

    for (const [index, item] of input.items.entries()) {
      const u = await c.query<{
        conversion_factor: string;
        tracking_policy: string;
        allows_fraction: boolean;
      }>(
        `
        SELECT
          u.conversion_factor,
          v.tracking_policy,
          un.allows_fraction
        FROM product_variant_units u

        JOIN product_variants v
          ON v.id = u.product_variant_id

        JOIN products p
          ON p.id = v.product_id

        JOIN units un
          ON un.id = u.unit_id

        WHERE u.product_variant_id = $1
          AND u.unit_id = $2
          AND u.is_purchase_unit
          AND v.is_active
          AND v.deleted_at IS NULL
          AND p.is_active
          AND p.deleted_at IS NULL
          AND un.is_active
          AND un.deleted_at IS NULL

        FOR SHARE OF u, v, p, un
        `,
        [
          item.product_variant_id,
          item.unit_id,
        ],
      );

      const unit = u.rows[0];

      if (!unit) {
        throw Error("PURCHASE_UNIT_INVALID");
      }

      const precision = await c.query<{
        valid: boolean;
      }>(
        `
        SELECT
          (
            $1::numeric * $2::numeric
            =
            ROUND($1::numeric * $2::numeric, 8)
          )
          AND
          (
            $3::boolean
            OR $1::numeric = TRUNC($1::numeric)
          ) AS valid
        `,
        [
          item.quantity,
          unit.conversion_factor,
          unit.allows_fraction,
        ],
      );

      if (!precision.rows[0]?.valid) {
        throw Error("PURCHASE_QUANTITY_INVALID");
      }

      const batch =
        unit.tracking_policy === "BATCH" ||
        unit.tracking_policy === "BATCH_EXPIRY";

      if (
        batch !== !!item.batch_number ||
        (
          unit.tracking_policy === "BATCH_EXPIRY" &&
          !item.expiry_date
        ) ||
        (
          unit.tracking_policy === "BATCH" &&
          !!item.expiry_date
        ) ||
        (
          !batch &&
          (
            !!item.manufacture_date ||
            !!item.expiry_date
          )
        )
      ) {
        throw Error("PURCHASE_BATCH_INVALID");
      }

      const serial =
        unit.tracking_policy === "SERIAL";

      if (!serial && item.serial_numbers.length) {
        throw Error("PURCHASE_SERIAL_INVALID");
      }

      if (serial) {
        const valid = await c.query<{
          valid: boolean;
        }>(
          `
          SELECT
            $1::numeric * $2::numeric
            =
            $3::integer AS valid
          `,
          [
            item.quantity,
            unit.conversion_factor,
            item.serial_numbers.length,
          ],
        );

        if (
          !valid.rows[0]?.valid ||
          !item.serial_numbers.length
        ) {
          throw Error("PURCHASE_SERIAL_INVALID");
        }
      }

      // Insert purchase item with acquisition costs.

      const row = await c.query<{ id: string }>(
        `
        INSERT INTO purchase_items (
          purchase_id,
          line_number,
          product_variant_id,
          unit_id,
          quantity,
          conversion_factor,
          unit_cost,
          selling_price,
          discount_amount,
          tax_amount,
          batch_number,
          manufacture_date,
          expiry_date,
          notes,
          recoverable_tax_amount,
          allocated_freight_amount,
          allocated_other_cost
        )
        VALUES (
          $1,$2,$3,$4,
          $5,$6,$7,$8,
          $9,$10,$11,$12,
          $13,$14,$15,$16,$17
        )
        RETURNING id
        `,
        [
          id,
          index + 1,
          item.product_variant_id,
          item.unit_id,
          item.quantity,
          unit.conversion_factor,
          item.unit_cost,
          item.selling_price ?? null,
          item.discount_amount,
          item.tax_amount,
          item.batch_number ?? null,
          item.manufacture_date ?? null,
          item.expiry_date ?? null,
          item.notes ?? null,
          item.recoverable_tax_amount ?? null,
          item.allocated_freight_amount,
          item.allocated_other_cost,
        ],
      );

      for (const serialNumber of item.serial_numbers) {
        await c.query(
          `
          INSERT INTO purchase_item_serials (
            purchase_item_id,
            product_variant_id,
            serial_number
          )
          VALUES ($1, $2, $3)
          `,
          [
            row.rows[0]!.id,
            item.product_variant_id,
            serialNumber,
          ],
        );
      }
    }

    // Supplier invoice total remains separate
    // from additional acquisition expenses.

    await c.query(
      `
      UPDATE purchases
      SET subtotal = (
        SELECT SUM(line_total)
        FROM purchase_items
        WHERE purchase_id = $1
      ),
      grand_total = (
        SELECT SUM(line_total)
        FROM purchase_items
        WHERE purchase_id = $1
      )
      WHERE id = $1
      `,
      [id],
    );

    await createAuditLog(c, {
      tableName: "purchases",
      recordId: id,
      action: "CREATE",
      performedBy: user,
      newValues: {
        status: "DRAFT",
      },
    });

    return id;
  });

  return get(id);
}

// ======================================================
// GET PURCHASE DETAILS
// ======================================================

export async function get(id: string) {
  const h = await pool.query(
    `
    SELECT
      p.*,
      s.name AS supplier_name,
      l.name AS location_name,

      COALESCE(
        (
          SELECT SUM(amount)
          FROM purchase_payments
          WHERE purchase_id = p.id
        ),
        0
      ) AS amount_paid

    FROM purchases p

    JOIN suppliers s
      ON s.id = p.supplier_id

    LEFT JOIN inventory_locations l
      ON l.id = p.location_id

    WHERE p.id = $1
    `,
    [id],
  );

  if (!h.rows[0]) {
    return null;
  }

  const items = await pool.query(
    `
    SELECT
      i.*,
      v.sku_code,
      v.variant_name,

      COALESCE(
        (
          SELECT json_agg(
            json_build_object(
              'id', ps.id,
              'serial_number', ps.serial_number,
              'inventory_serial_id',
                ps.inventory_serial_id
            )
            ORDER BY ps.serial_number
          )
          FROM purchase_item_serials ps
          WHERE ps.purchase_item_id = i.id
        ),
        '[]'::json
      ) AS serials

    FROM purchase_items i

    JOIN product_variants v
      ON v.id = i.product_variant_id

    WHERE i.purchase_id = $1

    ORDER BY i.line_number
    `,
    [id],
  );

  const payments = await pool.query(
    `
    SELECT *
    FROM purchase_payments
    WHERE purchase_id = $1
    ORDER BY paid_at, id
    `,
    [id],
  );

  return {
    ...h.rows[0],
    items: items.rows,
    payments: payments.rows,
  };
}

// ======================================================
// LIST PURCHASES
// ======================================================

export async function list(
  search: string,
  page: number,
  limit: number,
) {
  const count = await pool.query<{ total: number }>(
    `
    SELECT COUNT(*)::int AS total
    FROM purchases
    WHERE purchase_number ILIKE '%' || $1 || '%'
       OR supplier_invoice_number ILIKE '%' || $1 || '%'
    `,
    [search],
  );

  const rows = await pool.query(
    `
    SELECT *
    FROM purchases
    WHERE purchase_number ILIKE '%' || $1 || '%'
       OR supplier_invoice_number ILIKE '%' || $1 || '%'
    ORDER BY created_at DESC, id DESC
    LIMIT $2 OFFSET $3
    `,
    [search, limit, (page - 1) * limit],
  );

  return {
    data: rows.rows,
    total: count.rows[0]?.total ?? 0,
  };
}

// ======================================================
// CANCEL PURCHASE
// ======================================================

export async function updateDraftSellingPrice(id:string,itemId:string,price:string,user:string){
  await withTransaction(async client=>{
    const purchase=await header(client,id);if(purchase.status!=="DRAFT")throw Error("PURCHASE_INVALID_STATUS");
    const old=await client.query<{selling_price:string|null}>("SELECT selling_price::text FROM purchase_items WHERE id=$1 AND purchase_id=$2 FOR UPDATE",[itemId,id]);
    if(!old.rowCount)throw Error("PURCHASE_ITEM_NOT_FOUND");
    await client.query("UPDATE purchase_items SET selling_price=$3,updated_at=NOW() WHERE id=$1 AND purchase_id=$2",[itemId,id,price]);
    await createAuditLog(client,{tableName:"purchase_items",recordId:itemId,action:"UPDATE",performedBy:user,oldValues:old.rows[0] ?? null,newValues:{selling_price:price}});
  });
  return get(id);
}

export async function cancel(
  id: string,
  user: string,
) {
  await withTransaction(async (c) => {
    const h = await header(c, id);

    if (h.status !== "DRAFT") {
      throw Error("PURCHASE_INVALID_STATUS");
    }

    await c.query(
      `
      UPDATE purchases
      SET status = 'CANCELLED',
          updated_at = NOW()
      WHERE id = $1
      `,
      [id],
    );

    await createAuditLog(c, {
      tableName: "purchases",
      recordId: id,
      action: "UPDATE",
      performedBy: user,
      oldValues: {
        status: "DRAFT",
      },
      newValues: {
        status: "CANCELLED",
      },
    });
  });

  return get(id);
}

// ======================================================
// RECEIVE PURCHASE
// ======================================================

export async function receive(
  id: string,
  user: string,
) {
  await withTransaction(async (c) => {
    const h = await header(c, id);

    // Prevent duplicate stock receiving.
    if (h.status === "RECEIVED") {
      return;
    }

    if (h.status !== "DRAFT") {
      throw Error("PURCHASE_INVALID_STATUS");
    }

    if (!h.location_id) {
      throw Error("PURCHASE_LOCATION_INVALID");
    }

    await activeLocation(c, h.location_id);

    const supplier = await c.query(
      `
      SELECT id
      FROM suppliers
      WHERE id = $1
        AND is_active
        AND deleted_at IS NULL
      FOR SHARE
      `,
      [h.supplier_id],
    );

    if (!supplier.rowCount) {
      throw Error("PURCHASE_SUPPLIER_INVALID");
    }

    const items = await c.query<{
      id: string;
      product_variant_id: string;
      unit_id: string;
      quantity: string;
      conversion_factor: string;
      base_quantity: string;
      unit_cost: string;
      selling_price: string | null;
      base_unit_id: string | null;
      batch_number: string | null;
      manufacture_date: Date | null;
      expiry_date: Date | null;
      notes: string | null;
      tracking_policy: string;
    }>(
      `
      SELECT
        i.*,
        v.tracking_policy,
        v.base_unit_id

      FROM purchase_items i

      JOIN product_variants v
        ON v.id = i.product_variant_id

      JOIN products p
        ON p.id = v.product_id

      JOIN product_variant_units u
        ON u.product_variant_id = i.product_variant_id
       AND u.unit_id = i.unit_id

      WHERE i.purchase_id = $1
        AND v.is_active
        AND v.deleted_at IS NULL
        AND p.is_active
        AND p.deleted_at IS NULL
        AND u.is_purchase_unit

      ORDER BY
        i.product_variant_id,
        i.batch_number NULLS FIRST,
        i.id

      FOR SHARE OF v, p, u
      `,
      [id],
    );

    const expected = await c.query<{
      total: number;
    }>(
      `
      SELECT COUNT(*)::int AS total
      FROM purchase_items
      WHERE purchase_id = $1
      `,
      [id],
    );

    if (
      !items.rowCount ||
      items.rowCount !== expected.rows[0]?.total
    ) {
      throw Error("PURCHASE_ITEM_UNAVAILABLE");
    }

    const priceCheck=await c.query<{missing:boolean;conflicting:boolean;too_small:boolean}>(`SELECT
      EXISTS(SELECT 1 FROM purchase_items WHERE purchase_id=$1 AND (selling_price IS NULL OR selling_price<=0)) AS missing,
      EXISTS(SELECT 1 FROM purchase_items WHERE purchase_id=$1 AND selling_price>0 AND round(selling_price/conversion_factor,12)<=0) AS too_small,
      EXISTS(SELECT 1 FROM purchase_items WHERE purchase_id=$1 AND selling_price>0 GROUP BY product_variant_id HAVING count(DISTINCT round(selling_price/conversion_factor,12))>1) AS conflicting`,[id]);
    if(priceCheck.rows[0]?.missing)throw Error("PURCHASE_SELLING_PRICE_REQUIRED");
    if(priceCheck.rows[0]?.too_small)throw Error("PURCHASE_SELLING_PRICE_TOO_SMALL");
    if(priceCheck.rows[0]?.conflicting)throw Error("PURCHASE_SELLING_PRICE_CONFLICT");
    const pricedVariants=new Set<string>();
    for(const item of items.rows){
      if(pricedVariants.has(item.product_variant_id))continue;
      if(!item.base_unit_id||!item.selling_price)throw Error("PURCHASE_SELLING_PRICE_REQUIRED");
      const price=await c.query<{price:string}>("SELECT round($1::numeric/$2::numeric,12)::text AS price",[item.selling_price,item.conversion_factor]);
      await setBaseSellingPrice(c,item.product_variant_id,item.base_unit_id,price.rows[0]!.price,user,`purchase:${id}`);
      pricedVariants.add(item.product_variant_id);
    }

    // Retrieve acquisition costs using PostgreSQL.

    const costs = new Map(
      (await getPurchaseAcquisitionCosts(c, id)).map(
        (cost) => [
          cost.purchase_item_id,
          cost,
        ],
      ),
    );

    for (const item of items.rows) {
      const cost =
        costs.get(item.id)?.acquisition_cost;

      if (cost == null) {
        throw Error("PURCHASE_COST_UNKNOWN");
      }

      let batchId: string | null = null;

      // ==================================================
      // BATCH TRACKING
      // ==================================================

      if (
        item.tracking_policy === "BATCH" ||
        item.tracking_policy === "BATCH_EXPIRY"
      ) {
        const created = await c.query<{
          id: string;
        }>(
          `
          INSERT INTO inventory_batches (
            product_variant_id,
            batch_number,
            manufacture_date,
            expiry_date
          )
          VALUES ($1, $2, $3, $4)
          ON CONFLICT DO NOTHING
          RETURNING id
          `,
          [
            item.product_variant_id,
            item.batch_number,
            item.manufacture_date,
            item.expiry_date,
          ],
        );

        if (created.rows[0]) {
          batchId = created.rows[0].id;
        } else {
          const existing = await c.query<{
            id: string;
            compatible: boolean;
          }>(
            `
            SELECT
              id,
              (
                manufacture_date
                  IS NOT DISTINCT FROM $3::date

                AND expiry_date
                  IS NOT DISTINCT FROM $4::date
              ) AS compatible

            FROM inventory_batches

            WHERE product_variant_id = $1
              AND UPPER(BTRIM(batch_number))
                  = UPPER(BTRIM($2))

            FOR SHARE
            `,
            [
              item.product_variant_id,
              item.batch_number,
              item.manufacture_date,
              item.expiry_date,
            ],
          );

          if (!existing.rows[0]?.compatible) {
            throw Error("PURCHASE_BATCH_CONFLICT");
          }

          batchId = existing.rows[0].id;
        }

        await c.query(
          `
          UPDATE purchase_items
          SET batch_id = $2,
              updated_at = NOW()
          WHERE id = $1
          `,
          [item.id, batchId],
        );
      }

      // ==================================================
      // SERIAL TRACKING
      // ==================================================

      if (item.tracking_policy === "SERIAL") {
        const serials = await c.query<{
          id: string;
          serial_number: string;
        }>(
          `
          SELECT id, serial_number
          FROM purchase_item_serials
          WHERE purchase_item_id = $1
          ORDER BY id
          FOR UPDATE
          `,
          [item.id],
        );

        const valid = await c.query<{
          valid: boolean;
        }>(
          `
          SELECT
            $1::numeric = $2::integer AS valid
          `,
          [
            item.base_quantity,
            serials.rows.length,
          ],
        );

        if (
          !valid.rows[0]?.valid ||
          !serials.rowCount
        ) {
          throw Error("PURCHASE_SERIAL_INVALID");
        }

        for (const serial of serials.rows) {
          const created = await c.query<{
            id: string;
          }>(
            `
            INSERT INTO inventory_serials (
              product_variant_id,
              serial_number,
              current_location_id,
              serial_status
            )
            VALUES (
              $1, $2, $3, 'AVAILABLE'
            )
            RETURNING id
            `,
            [
              item.product_variant_id,
              serial.serial_number,
              h.location_id,
            ],
          );

          await c.query(
            `
            UPDATE purchase_item_serials
            SET inventory_serial_id = $2
            WHERE id = $1
            `,
            [
              serial.id,
              created.rows[0]!.id,
            ],
          );
        }
      }

      // ==================================================
      // STOCK MOVEMENT
      // ==================================================

      const movement = await c.query<{
        id: string;
      }>(
        `
        INSERT INTO stock_movements (
          product_variant_id,
          location_id,
          batch_id,
          movement_type,
          quantity_delta,
          entered_quantity,
          unit_id,
          unit_conversion_factor,
          reference_type,
          reference_id,
          notes,
          created_by
        )
        VALUES (
          $1,
          $2,
          $3,
          'PURCHASE_RECEIPT',
          $4,
          $5,
          $6,
          $7,
          'PURCHASE',
          $8,
          $9,
          $10
        )
        RETURNING id
        `,
        [
          item.product_variant_id,
          h.location_id,
          batchId,
          item.base_quantity,
          item.quantity,
          item.unit_id,
          item.conversion_factor,
          id,
          item.notes,
          user,
        ],
      );

      // ==================================================
      // INVENTORY MOVEMENT COST
      // ==================================================

      await c.query(
        `
        INSERT INTO inventory_movement_costs (
          stock_movement_id,
          purchase_item_id,
          cost_delta
        )
        VALUES ($1, $2, $3)
        `,
        [
          movement.rows[0]!.id,
          item.id,
          cost,
        ],
      );

      // ==================================================
      // INDIVIDUAL SERIAL ACQUISITION COST
      // ==================================================

      if (item.tracking_policy === "SERIAL") {
        // Distribute total acquisition cost.
        // The final serial receives the rounding remainder.

        await c.query(
          `
          WITH ranked AS (
            SELECT
              inventory_serial_id,
              ROW_NUMBER() OVER (
                ORDER BY id
              ) AS rn,
              COUNT(*) OVER () AS n

            FROM purchase_item_serials
            WHERE purchase_item_id = $1
          ),

          shares AS (
            SELECT
              *,
              TRUNC($2::numeric / n, 12) AS share
            FROM ranked
          )

          INSERT INTO inventory_serial_costs (
            inventory_serial_id,
            purchase_item_id,
            acquisition_cost
          )

          SELECT
            inventory_serial_id,
            $1,

            CASE
              WHEN rn = n
              THEN $2::numeric - share * (n - 1)
              ELSE share
            END

          FROM shares
          `,
          [item.id, cost],
        );
      }
    }

    // ==================================================
    // COMPLETE PURCHASE RECEIVING
    // ==================================================

    await c.query(
      `
      UPDATE purchases
      SET status = 'RECEIVED',
          received_by = $2,
          received_at = NOW(),
          updated_at = NOW()
      WHERE id = $1
      `,
      [id, user],
    );

    await createAuditLog(c, {
      tableName: "purchases",
      recordId: id,
      action: "UPDATE",
      performedBy: user,
      oldValues: {
        status: "DRAFT",
      },
      newValues: {
        status: "RECEIVED",
      },
    });
  });

  return get(id);
}

// ======================================================
// PURCHASE PAYMENT
// ======================================================

export async function addPayment(
  id: string,
  input: PaymentInput,
  user: string,
) {
  return withTransaction(async (c) => {
    await c.query(
      `
      SELECT pg_advisory_xact_lock(
        hashtextextended($1, 0)
      )
      `,
      [input.idempotency_key],
    );

    const old = await c.query<{
      id: string;
      purchase_id: string;
      payment_method: string;
      amount: string;
      payment_reference: string | null;
      notes: string | null;
    }>(
      `
      SELECT
        id,
        purchase_id,
        payment_method,
        amount,
        payment_reference,
        notes

      FROM purchase_payments

      WHERE idempotency_key = $1
      `,
      [input.idempotency_key],
    );

    if (old.rows[0]) {
      const p = old.rows[0];

      const equal = await c.query<{
        ok: boolean;
      }>(
        `
        SELECT
          $1::numeric = $2::numeric AS ok
        `,
        [p.amount, input.amount],
      );

      if (
        p.purchase_id !== id ||
        p.payment_method !== input.payment_method ||
        p.payment_reference !==
          (input.payment_reference ?? null) ||
        p.notes !== (input.notes ?? null) ||
        !equal.rows[0]?.ok
      ) {
        throw Error(
          "PURCHASE_PAYMENT_KEY_CONFLICT",
        );
      }

      return {
        id: p.id,
        replayed: true,
      };
    }

    const h = await header(c, id);

    if (h.status !== "RECEIVED") {
      throw Error("PURCHASE_INVALID_STATUS");
    }

    const check = await c.query<{
      ok: boolean;
    }>(
      `
      SELECT
        COALESCE(SUM(amount), 0)
        + $2::numeric
        <= $3::numeric AS ok

      FROM purchase_payments
      WHERE purchase_id = $1
      `,
      [
        id,
        input.amount,
        h.grand_total,
      ],
    );

    if (!check.rows[0]?.ok) {
      throw Error(
        "PURCHASE_PAYMENT_EXCEEDS_TOTAL",
      );
    }

    const r = await c.query<{ id: string }>(
      `
      INSERT INTO purchase_payments (
        purchase_id,
        payment_method,
        amount,
        payment_reference,
        notes,
        recorded_by,
        idempotency_key
      )
      VALUES (
        $1,$2,$3,$4,$5,$6,$7
      )
      RETURNING id
      `,
      [
        id,
        input.payment_method,
        input.amount,
        input.payment_reference ?? null,
        input.notes ?? null,
        user,
        input.idempotency_key,
      ],
    );

    await createAuditLog(c, {
      tableName: "purchase_payments",
      recordId: r.rows[0]!.id,
      action: "CREATE",
      performedBy: user,
      newValues: {
        purchase_id: id,
        amount: input.amount,
        payment_method: input.payment_method,
      },
    });

    return {
      id: r.rows[0]!.id,
      replayed: false,
    };
  });
}

// ======================================================
// SUPPLIER LIFECYCLE
// ======================================================

export type SupplierAction =
  | "activate"
  | "deactivate"
  | "archive"
  | "restore";

export async function getSupplier(id: string) {
  const result = await pool.query(
    `
    SELECT *
    FROM suppliers
    WHERE id = $1
    `,
    [id],
  );

  if (!result.rows[0]) {
    throw Error("SUPPLIER_NOT_FOUND");
  }

  return result.rows[0];
}

// ======================================================
// ARCHIVED SUPPLIERS
// ======================================================

export async function listArchivedSuppliers(
  search: string,
  page: number,
  limit: number,
) {
  const where = `
    deleted_at IS NOT NULL
    AND name ILIKE '%' || $1 || '%'
  `;

  const count = await pool.query<{
    total: number;
  }>(
    `
    SELECT COUNT(*)::int AS total
    FROM suppliers
    WHERE ${where}
    `,
    [search],
  );

  const rows = await pool.query(
    `
    SELECT *
    FROM suppliers
    WHERE ${where}
    ORDER BY name, id
    LIMIT $2 OFFSET $3
    `,
    [
      search,
      limit,
      (page - 1) * limit,
    ],
  );

  return {
    data: rows.rows,
    total: count.rows[0]?.total ?? 0,
  };
}

// ======================================================
// SUPPLIER FINANCIAL SUMMARY
// ======================================================

const supplierSummarySql = `
  WITH received AS (
    SELECT id, grand_total
    FROM purchases
    WHERE supplier_id = $1
      AND status = 'RECEIVED'
  ),

  totals AS (
    SELECT

      COALESCE(
        (
          SELECT SUM(grand_total)
          FROM received
        ),
        0
      ) AS gross_purchases,

      COALESCE(
        (
          SELECT SUM(pp.amount)
          FROM purchase_payments pp
          JOIN received r
            ON r.id = pp.purchase_id
        ),
        0
      ) AS payments,

      COALESCE(
        (
          SELECT SUM(pr.subtotal)
          FROM purchase_returns pr
          JOIN received r
            ON r.id = pr.purchase_id
          WHERE pr.status = 'POSTED'
        ),
        0
      ) AS posted_returns
  )

  SELECT
    *,
    gross_purchases
      - payments
      - posted_returns
      AS provisional_net_payable

  FROM totals
`;

export async function getSupplierSummary(
  id: string,
) {
  await getSupplier(id);

  const result = await pool.query(
    supplierSummarySql,
    [id],
  );

  return {
    ...result.rows[0],
    provisional: true,
  };
}

// ======================================================
// CHANGE SUPPLIER STATUS
// ======================================================

export async function changeSupplierStatus(
  id: string,
  action: SupplierAction,
  user: string,
) {
  return withTransaction(async (c) => {
    const result = await c.query(
      `
      SELECT *
      FROM suppliers
      WHERE id = $1
      FOR UPDATE
      `,
      [id],
    );

    const old = result.rows[0];

    if (!old) {
      throw Error("SUPPLIER_NOT_FOUND");
    }

    if (
      action === "restore"
        ? !old.deleted_at
        : !!old.deleted_at
    ) {
      throw Error("SUPPLIER_INVALID_STATUS");
    }

    if (action === "archive") {
      const guard = await c.query<{
        blocked: boolean;
      }>(
        `
        SELECT

          EXISTS (
            SELECT 1
            FROM purchases p

            WHERE p.supplier_id = $1

              AND (
                p.status = 'DRAFT'

                OR (
                  p.status = 'RECEIVED'

                  AND p.grand_total <> COALESCE(
                    (
                      SELECT SUM(amount)
                      FROM purchase_payments
                      WHERE purchase_id = p.id
                    ),
                    0
                  )
                )
              )
          )

          OR EXISTS (
            SELECT 1
            FROM purchase_returns
            WHERE supplier_id = $1
              AND status IN ('DRAFT', 'POSTED')
          )

          AS blocked
        `,
        [id],
      );

      if (guard.rows[0]?.blocked) {
        throw Error("SUPPLIER_ARCHIVE_BLOCKED");
      }
    }

    const updated = await c.query(
      `
      UPDATE suppliers

      SET is_active = $2,

          deleted_at = CASE
            WHEN $3::boolean THEN NOW()
            ELSE NULL
          END,

          updated_at = NOW()

      WHERE id = $1

      RETURNING *
      `,
      [
        id,
        action === "activate",
        action === "archive",
      ],
    );

    const auditAction = {
      activate: "ACTIVATE",
      deactivate: "DEACTIVATE",
      archive: "DELETE",
      restore: "RESTORE",
    } as const;

    await createAuditLog(c, {
      tableName: "suppliers",
      recordId: id,
      action: auditAction[action],
      performedBy: user,

      oldValues: {
        is_active: old.is_active,
        deleted_at: old.deleted_at,
      },

      newValues: {
        is_active: updated.rows[0].is_active,
        deleted_at: updated.rows[0].deleted_at,
      },
    });

    return updated.rows[0];
  });
}

// ======================================================
// SUPPLIER PURCHASE AND PAYMENT HISTORY
// ======================================================

export async function listSupplierHistory(
  id: string,
  kind: "purchases" | "payments",
  search: string,
  page: number,
  limit: number,
) {
  await getSupplier(id);

  const from =
    kind === "purchases"
      ? "purchases p"
      : `
        purchase_payments pp
        JOIN purchases p
          ON p.id = pp.purchase_id
      `;

  const where = `
    p.supplier_id = $1

    AND (
      p.purchase_number ILIKE '%' || $2 || '%'

      OR COALESCE(
        p.supplier_invoice_number,
        ''
      ) ILIKE '%' || $2 || '%'
    )
  `;

  const select =
    kind === "purchases"
      ? "p.*"
      : `
        pp.*,
        p.purchase_number,
        p.supplier_invoice_number
      `;

  const order =
    kind === "purchases"
      ? "p.created_at DESC, p.id DESC"
      : "pp.paid_at DESC, pp.id DESC";

  const count = await pool.query<{
    total: number;
  }>(
    `
    SELECT COUNT(*)::int AS total
    FROM ${from}
    WHERE ${where}
    `,
    [id, search],
  );

  const rows = await pool.query(
    `
    SELECT ${select}
    FROM ${from}
    WHERE ${where}
    ORDER BY ${order}
    LIMIT $3 OFFSET $4
    `,
    [
      id,
      search,
      limit,
      (page - 1) * limit,
    ],
  );

  return {
    data: rows.rows,
    total: count.rows[0]?.total ?? 0,
  };
}
