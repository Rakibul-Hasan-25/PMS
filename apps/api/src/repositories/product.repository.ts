
import type { PoolClient } from "pg";
import { randomBytes } from "node:crypto";
import { pool } from "../config/database.js";
import { withTransaction } from "../utils/with-transaction.js";
import { updatedGeneralSku } from "../utils/sku.js";
import { createAuditLog } from "../services/audit-log.service.js";

import type {
  AddProductVariantInput,
  CreateProductInput,
  ProductListQuery,
  UpdateProductInput,
  VariantInput,
} from "../validators/product.validator.js";

import type {
  ProductDetails,
  ProductListResult,
  ProductRow,
} from "../types/product.types.js";

type MedicineDetails = {
  generic_name_id?: string | null | undefined;
  strength_id: string;
  dosage_form_id: string;
  manufacturer_id?: string | null | undefined;
  category_id?: string | null | undefined;
};

type AttributeDefinition = {
  id: string;
  name: string;
  data_type: "TEXT" | "NUMBER" | "BOOLEAN" | "DATE";
  unit_label: string | null;
  is_required: boolean;
  category_id: string | null;
};

type ProductVariantDetail = {
  id: string;
  product_id: string;
  variant_name: string;
  sku_code: string;
  tracking_policy: "QUANTITY" | "BATCH" | "BATCH_EXPIRY" | "SERIAL";
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
  base_unit_id: string | null;
  units: Array<Record<string, unknown>>;
  attributes: Array<Record<string, unknown>>;
  barcodes: Array<Record<string, unknown>>;
  medicine: Record<string, unknown> | null;
};

const medicineMasterTables = {
  generic_name_id: "generic_names",
  strength_id: "medicine_strengths",
  dosage_form_id: "dosage_forms",
  manufacturer_id: "manufacturers",
  category_id: "medicine_categories",
} as const;

function fail(message: string): never {
  throw new Error(message);
}

// ---------------------------------------------------------
// GENERAL CODE NORMALIZATION
// ---------------------------------------------------------

function toCodeSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ---------------------------------------------------------
// MEDICINE SKU COMPONENTS
// ---------------------------------------------------------

function getMedicineStrengthCode(strengthName: string): string {
  const trimmed = strengthName.trim();

  // 500 mg -> 500
  // 1 mg -> 1
  // 0.5 mg -> 0P5
  const simpleMg = trimmed.match(/^(\d+(?:\.\d+)?)\s*mg$/i);

  const value = simpleMg?.[1] ?? trimmed.replace(/\./g, "P");

  const code = toCodeSlug(value);

  if (!code) {
    fail("MEDICINE_STRENGTH_SKU_INVALID");
  }

  return code;
}

function getDosageFormCode(dosageFormName: string): string {
  const normalized = dosageFormName
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

  const abbreviations: Record<string, string> = {
    tablet: "TAB",
    tablets: "TAB",
    capsule: "CAP",
    capsules: "CAP",
    syrup: "SYP",
    suspension: "SUS",
    injection: "INJ",
    solution: "SOL",
    "oral solution": "ORS",
    cream: "CRM",
    ointment: "OINT",
    gel: "GEL",
    drops: "DROP",
    "eye drops": "EYED",
    "ear drops": "EARD",
    "nasal drops": "NASD",
    suppository: "SUP",
    powder: "POW",
    sachet: "SAC",
    inhaler: "INH",
    spray: "SPR",
    lotion: "LOT",
    lozenge: "LOZ",
    patch: "PCH",
    mouthwash: "MWH",
  };

  const knownCode = abbreviations[normalized];

  if (knownCode) {
    return knownCode;
  }

  // Fallback for dosage forms not explicitly mapped.
  const fallback = toCodeSlug(dosageFormName)
    .replace(/-/g, "")
    .slice(0, 4);

  if (!fallback) {
    fail("MEDICINE_DOSAGE_FORM_SKU_INVALID");
  }

  return fallback;
}

export function medicineSkuPrefix(brand: string, strength: string, form: string): string {
  const brandCode=toCodeSlug(brand);
  if (!brandCode) fail("MEDICINE_BRAND_SKU_INVALID");
  return `${brandCode}-${getMedicineStrengthCode(strength)}-${getDosageFormCode(form)}`;
}

export async function updatedMedicineSku(client: PoolClient, brand: string, strength: string, form: string, currentSku: string): Promise<string> {
  const prefix = `${toCodeSlug(brand)}-${getMedicineStrengthCode(strength)}-${getDosageFormCode(form)}`;
  let suffix = currentSku.match(/-(\d+)$/)?.[1];
  if (!suffix) {
    const result = await client.query<{value:string}>("SELECT nextval('product_variant_sku_seq')::text AS value");
    suffix = result.rows[0]!.value.padStart(4, "0");
  }
  return `${prefix}-${suffix}`;
}

// ---------------------------------------------------------
// SKU GENERATION
// ---------------------------------------------------------

async function generateSku(
  client: PoolClient,
  productName: string,
  variantName: string,
  productType: "MEDICINE" | "GENERAL",
  brandName: string | null,
  medicine?: MedicineDetails,
): Promise<string> {
  let skuPrefix: string;
  let sequencePadding: number;

  if (productType === "MEDICINE") {
    if (!medicine || !brandName) {
      fail("MEDICINE_DETAILS_REQUIRED");
    }

    const [strength, dosageForm] = await Promise.all([
      findActiveRecord(
        client,
        medicineMasterTables.strength_id,
        medicine.strength_id,
      ),
      findActiveRecord(
        client,
        medicineMasterTables.dosage_form_id,
        medicine.dosage_form_id,
      ),
    ]);

    if (!strength) {
      fail("MEDICINE_STRENGTH_INVALID");
    }

    if (!dosageForm) {
      fail("MEDICINE_DOSAGE_FORM_INVALID");
    }

    const brandCode = toCodeSlug(brandName);
    const strengthCode = getMedicineStrengthCode(strength.name);
    const dosageFormCode = getDosageFormCode(dosageForm.name);

    if (!brandCode) {
      fail("MEDICINE_BRAND_SKU_INVALID");
    }

    skuPrefix = `${brandCode}-${strengthCode}-${dosageFormCode}`;
    sequencePadding = 4;
  } else {
    const productPart = toCodeSlug(productName);
    const variantPart = toCodeSlug(variantName);

    if (!productPart || !variantPart) {
      fail("SKU_GENERATION_FAILED");
    }

    skuPrefix = `${productPart}-${variantPart}`;
    sequencePadding = 6;
  }

  const sequenceResult = await client.query<{
    sequence_number: string;
  }>(
    `SELECT nextval('product_variant_sku_seq')::text
       AS sequence_number`,
  );

  const sequenceNumber = sequenceResult.rows[0]?.sequence_number;

  if (!sequenceNumber) {
    fail("SKU_GENERATION_FAILED");
  }

  return `${skuPrefix}-${sequenceNumber.padStart(sequencePadding, "0")}`;
}

// ---------------------------------------------------------
// INTERNAL BARCODE GENERATION
// ---------------------------------------------------------

async function generateInternalBarcodePrefix(
  client: PoolClient,
): Promise<string> {
  const result = await client.query<{
    pharmacy_name: string;
    legal_business_name: string | null;
  }>(
    `SELECT pharmacy_name, legal_business_name
     FROM pharmacies
     LIMIT 1`,
  );

  const pharmacy = result.rows[0];

  if (!pharmacy) {
    fail("PHARMACY_NOT_FOUND");
  }

  const registeredName =
    pharmacy.pharmacy_name?.trim() ||
    pharmacy.legal_business_name?.trim() ||
    "";

  const normalizedName = toCodeSlug(registeredName).replace(/-/g, "");

  if (!normalizedName) {
    fail("PHARMACY_NAME_INVALID_FOR_BARCODE");
  }

  return normalizedName.slice(0, 4);
}

function generateSecureBarcodeSuffix(): string {
  // Excludes easily confused characters: I, O, 0 and 1.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = randomBytes(12);

  let suffix = "";

  for (const byte of random) {
    suffix += alphabet[byte % alphabet.length];
  }

  return suffix;
}

async function insertInternalBarcode(
  client: PoolClient,
  variantId: string,
  prefix: string,
  isPrimary: boolean,
): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const barcodeValue =
      `${prefix}-${generateSecureBarcodeSuffix()}`;

    const result = await client.query<{ id: string }>(
      `INSERT INTO product_barcodes
         (product_variant_id, barcode_value, barcode_type, is_primary)
       VALUES ($1, $2, 'INTERNAL', $3)
       ON CONFLICT DO NOTHING
       RETURNING id`,
      [variantId, barcodeValue, isPrimary],
    );

    if (result.rows[0]) {
      return;
    }
  }

  fail("INTERNAL_BARCODE_GENERATION_FAILED");
}

// ---------------------------------------------------------
// MASTER DATA VALIDATION
// ---------------------------------------------------------

async function findActiveRecord(
  client: PoolClient,
  table: string,
  id: string,
): Promise<{ id: string; name: string } | null> {
  const allowedTables = new Set([
    "generic_names",
    "medicine_strengths",
    "dosage_forms",
    "manufacturers",
    "medicine_categories",
  ]);

  if (!allowedTables.has(table)) {
    throw new Error("INVALID_MASTER_TABLE");
  }

  const result = await client.query<{ id: string; name: string }>(
    `SELECT id, name
     FROM ${table}
     WHERE id = $1
       AND is_active = TRUE
       AND deleted_at IS NULL
     LIMIT 1`,
    [id],
  );

  return result.rows[0] ?? null;
}

async function validateProductReferences(
  client: PoolClient,
  categoryId: string,
  brandId: string | null,
  productType?: "GENERAL" | "MEDICINE",
): Promise<{ brandName: string | null }> {
  const categoryResult = await client.query<{ id: string; department_name:string; product_type:string }>(
    `SELECT pc.id, d.name AS department_name, pc.product_type
     FROM product_categories pc
     JOIN departments d ON d.id = pc.department_id
     WHERE pc.id = $1
       AND pc.is_active = TRUE
       AND pc.deleted_at IS NULL
       AND d.is_active = TRUE
       AND d.deleted_at IS NULL
     LIMIT 1`,
    [categoryId],
  );

  if (categoryResult.rows.length === 0) {
    fail("PRODUCT_CATEGORY_INVALID");
  }

  if (productType === "MEDICINE" && categoryResult.rows[0]!.department_name.trim().toLowerCase() !== "pharmacy") fail("PRODUCT_DEPARTMENT_TYPE_MISMATCH");
  if (productType && categoryResult.rows[0]!.product_type !== "BOTH" && categoryResult.rows[0]!.product_type !== productType) fail("PRODUCT_CATEGORY_TYPE_MISMATCH");

  if (!brandId) {
    return { brandName: null };
  }

  const brandResult = await client.query<{ name: string; product_type:string }>(
    `SELECT name, product_type
     FROM brands
     WHERE id = $1
       AND is_active = TRUE
       AND deleted_at IS NULL
     LIMIT 1`,
    [brandId],
  );

  const brand = brandResult.rows[0];

  if (!brand) {
    fail("PRODUCT_BRAND_INVALID");
  }
  if (productType && brand.product_type !== "BOTH" && brand.product_type !== productType) fail("PRODUCT_BRAND_TYPE_MISMATCH");

  return { brandName: brand.name };
}

// ---------------------------------------------------------
// ATTRIBUTE VALIDATION
// ---------------------------------------------------------

function validateAttributeValue(
  definition: AttributeDefinition,
  value: string,
): void {
  if (
    definition.data_type === "NUMBER" &&
    (value.trim() === "" || !Number.isFinite(Number(value)))
  ) {
    fail(`ATTRIBUTE_VALUE_INVALID:${definition.name}:NUMBER`);
  }

  if (
    definition.data_type === "BOOLEAN" &&
    !["true", "false"].includes(value.toLowerCase())
  ) {
    fail(`ATTRIBUTE_VALUE_INVALID:${definition.name}:BOOLEAN`);
  }

  if (definition.data_type === "DATE") {
    const validFormat = /^\d{4}-\d{2}-\d{2}$/.test(value);

    const parsedDate = validFormat
      ? new Date(`${value}T00:00:00.000Z`)
      : new Date(Number.NaN);

    if (
      !validFormat ||
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== value
    ) {
      fail(`ATTRIBUTE_VALUE_INVALID:${definition.name}:DATE`);
    }
  }
}

async function resolveAttributes(
  client: PoolClient,
  categoryId: string | null,
  variant: VariantInput,
): Promise<{
  definitions: AttributeDefinition[];
  values: Map<string, string>;
}> {
  const values = new Map<string, string>(
    variant.attributes.map((item) => [
      item.attribute_definition_id,
      item.value_text,
    ]),
  );

  const requiredResult = await client.query<AttributeDefinition>(
    `SELECT id, name, data_type, unit_label, is_required, category_id
     FROM product_attribute_definitions
     WHERE deleted_at IS NULL
       AND is_required = TRUE
       AND (category_id IS NULL OR category_id = $1)`,
    [categoryId],
  );

  for (const required of requiredResult.rows) {
    if (!values.has(required.id)) {
      fail(`ATTRIBUTE_REQUIRED:${required.name}`);
    }
  }

  if (values.size === 0) {
    return { definitions: [], values };
  }

  const ids = [...values.keys()];

  const definitionsResult = await client.query<AttributeDefinition>(
    `SELECT id, name, data_type, unit_label, is_required, category_id
     FROM product_attribute_definitions
     WHERE id = ANY($1::uuid[])
       AND deleted_at IS NULL
       AND (category_id IS NULL OR category_id = $2)`,
    [ids, categoryId],
  );

  if (definitionsResult.rows.length !== ids.length) {
    fail("PRODUCT_ATTRIBUTE_INVALID");
  }

  for (const definition of definitionsResult.rows) {
    const value = values.get(definition.id);

    if (value !== undefined) {
      validateAttributeValue(definition, value);
    }
  }

  for (const selectedId of variant.variantNameAttributeIds) {
    if (!values.has(selectedId)) {
      fail("VARIANT_NAME_ATTRIBUTE_VALUE_MISSING");
    }
  }

  return {
    definitions: definitionsResult.rows,
    values,
  };
}

// ---------------------------------------------------------
// VARIANT NAME GENERATION
// ---------------------------------------------------------

async function resolveVariantName(
  client: PoolClient,
  productType: "MEDICINE" | "GENERAL",
  variant: VariantInput,
  medicine?: MedicineDetails,
  attributes?: {
    definitions: AttributeDefinition[];
    values: Map<string, string>;
  },
): Promise<string> {
  if (productType === "MEDICINE") {
    if (!medicine) {
      fail("MEDICINE_DETAILS_REQUIRED");
    }

    const strength = await findActiveRecord(
      client,
      medicineMasterTables.strength_id,
      medicine.strength_id,
    );

    const dosageForm = await findActiveRecord(
      client,
      medicineMasterTables.dosage_form_id,
      medicine.dosage_form_id,
    );

    if (!strength) {
      fail("MEDICINE_STRENGTH_INVALID");
    }

    if (!dosageForm) {
      fail("MEDICINE_DOSAGE_FORM_INVALID");
    }

    return `${strength.name} ${dosageForm.name}`.trim();
  }

  const resolved =
    attributes ?? (await resolveAttributes(client, null, variant));

  const definitionsById = new Map(
    resolved.definitions.map((definition) => [
      definition.id,
      definition,
    ]),
  );

  const nameParts = variant.variantNameAttributeIds.map(
    (attributeId) => {
      const definition = definitionsById.get(attributeId);
      const value = resolved.values.get(attributeId);

      if (!definition || value === undefined) {
        fail("VARIANT_NAME_ATTRIBUTE_INVALID");
      }

      return definition.unit_label
        ? `${value} ${definition.unit_label}`
        : value;
    },
  );

  return nameParts.join(" ").trim() || "Standard";
}

// ---------------------------------------------------------
// MEDICINE VALIDATION
// ---------------------------------------------------------

async function validateMedicineDetails(
  client: PoolClient,
  medicine: MedicineDetails,
): Promise<void> {
  for (const key of Object.keys(medicineMasterTables) as Array<
    keyof typeof medicineMasterTables
  >) {
    const value = medicine[key];

    if (value == null) {
      if (key === "strength_id" || key === "dosage_form_id") {
        fail("MEDICINE_DETAILS_REQUIRED");
      }

      continue;
    }

    const record = await findActiveRecord(
      client,
      medicineMasterTables[key],
      value,
    );

    if (!record) {
      fail(`MEDICINE_MASTER_INVALID:${key}`);
    }
  }
}

// ---------------------------------------------------------
// INSERT PRODUCT VARIANT
// ---------------------------------------------------------

async function insertVariant(
  client: PoolClient,
  productId: string,
  productName: string,
  categoryId: string | null,
  brandName: string | null,
  productType: "MEDICINE" | "GENERAL",
  variant: VariantInput,
  medicine?: MedicineDetails,
): Promise<string> {
  if (productType === "MEDICINE") {
    if (!medicine || !brandName) {
      fail("MEDICINE_BRAND_REQUIRED");
    }

    await validateMedicineDetails(client, medicine);
  }

  const attributes = await resolveAttributes(
    client,
    categoryId,
    variant,
  );

  const variantName = await resolveVariantName(
    client,
    productType,
    variant,
    medicine,
    attributes,
  );

  // Validate configured units.
  const unitIds = variant.units.map((unit) => unit.unit_id);

  const unitResult = await client.query<{ id: string }>(
    `SELECT id
     FROM units
     WHERE id = ANY($1::uuid[])
       AND is_active = TRUE
       AND deleted_at IS NULL`,
    [unitIds],
  );

  if (unitResult.rows.length !== unitIds.length) {
    fail("PRODUCT_UNIT_INVALID");
  }

  const baseUnit = variant.units.find(
    (unit) => unit.unit_id === variant.base_unit_id,
  );

  if (!baseUnit) {
    fail("PRODUCT_BASE_UNIT_INVALID");
  }

  if (baseUnit.conversion_factor !== 1) {
    fail("PRODUCT_BASE_UNIT_FACTOR_MUST_BE_ONE");
  }

  // Insert SKU and variant safely.
  // The unique database constraint handles concurrent collisions.
  let variantId: string | null = null;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const skuCode = await generateSku(
      client,
      productName,
      variantName,
      productType,
      brandName,
      medicine,
    );

    const variantResult = await client.query<{ id: string }>(
      `INSERT INTO product_variants
         (product_id, variant_name, sku_code, tracking_policy, base_unit_id)
       VALUES ($1, $2, $3, $4, NULL)
       ON CONFLICT (sku_code) DO NOTHING
       RETURNING id`,
      [
        productId,
        variantName,
        skuCode,
        variant.tracking_policy,
      ],
    );

    if (variantResult.rows[0]) {
      variantId = variantResult.rows[0].id;
      break;
    }
  }

  if (!variantId) {
    fail("SKU_GENERATION_FAILED");
  }

  // Insert unit conversions.
  for (const unit of variant.units) {
    await client.query(
      `INSERT INTO product_variant_units
         (product_variant_id, unit_id, conversion_factor,
          is_purchase_unit, is_sale_unit)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        variantId,
        unit.unit_id,
        unit.conversion_factor,
        unit.is_purchase_unit,
        unit.is_sale_unit,
      ],
    );
  }

  // Set base unit after inserting the unit configuration.
  await client.query(
    `UPDATE product_variants
     SET base_unit_id = $2,
         updated_at = NOW()
     WHERE id = $1`,
    [variantId, variant.base_unit_id],
  );

  // Insert attribute values.
  for (const attribute of variant.attributes) {
    await client.query(
      `INSERT INTO product_variant_attribute_values
         (product_variant_id, attribute_definition_id, value_text)
       VALUES ($1, $2, $3)`,
      [
        variantId,
        attribute.attribute_definition_id,
        attribute.value_text,
      ],
    );
  }

  // Only manufacturer barcodes may be submitted by the client.
  const manufacturerBarcodes = variant.barcodes;

  if (
    manufacturerBarcodes.some(
      (barcode) => barcode.barcode_type !== "MANUFACTURER",
    )
  ) {
    fail("CLIENT_CANNOT_CREATE_INTERNAL_BARCODE");
  }

  // Insert manufacturer barcodes.
  for (const barcode of manufacturerBarcodes) {
    await client.query(
      `INSERT INTO product_barcodes
         (product_variant_id, barcode_value, barcode_type, is_primary)
       VALUES ($1, $2, 'MANUFACTURER', $3)`,
      [
        variantId,
        barcode.barcode_value.trim(),
        barcode.is_primary,
      ],
    );
  }

  // If no manufacturer barcode is primary, the internal barcode is primary.
  const hasPrimaryManufacturerBarcode =
    manufacturerBarcodes.some((barcode) => barcode.is_primary);

  const barcodePrefix =
    await generateInternalBarcodePrefix(client);

  await insertInternalBarcode(
    client,
    variantId,
    barcodePrefix,
    !hasPrimaryManufacturerBarcode,
  );

  // Create medicine-specific record when applicable.
  if (productType === "MEDICINE" && medicine && brandName) {
    await client.query(
      `INSERT INTO medicines
         (brand_name, generic_name_id, strength_id, dosage_form_id,
          manufacturer_id, category_id, product_variant_id, barcode)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NULL)`,
      [
        brandName,
        medicine.generic_name_id ?? null,
        medicine.strength_id,
        medicine.dosage_form_id,
        medicine.manufacturer_id ?? null,
        medicine.category_id ?? null,
        variantId,
      ],
    );
  }

  return variantId;
}

// ---------------------------------------------------------
// GET PRODUCT DETAILS
// ---------------------------------------------------------

async function getProductDetailsWithClient(
  client: PoolClient,
  id: string,
  includeArchived = false,
): Promise<ProductDetails | null> {
  const productResult = await client.query<ProductRow>(
    `SELECT p.id, p.category_id, p.brand_id, p.name, p.description,
            p.is_active, p.created_at, p.updated_at, p.deleted_at,
            pc.name AS category_name,
            d.name AS department_name,
            b.name AS brand_name,
            CASE WHEN EXISTS (
              SELECT 1
              FROM medicines mx
              JOIN product_variants vx
                ON vx.id = mx.product_variant_id
              WHERE vx.product_id = p.id
            ) THEN 'MEDICINE' ELSE 'GENERAL' END AS product_type
     FROM products p
     LEFT JOIN product_categories pc ON pc.id = p.category_id
     LEFT JOIN departments d ON d.id = pc.department_id
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE p.id = $1
       ${includeArchived ? "" : "AND p.deleted_at IS NULL"}`,
    [id],
  );

  const product = productResult.rows[0];

  if (!product) {
    return null;
  }

  const variantsResult = await client.query<ProductVariantDetail>(
    `SELECT v.id, v.product_id, v.variant_name, v.sku_code, v.tracking_policy,
            v.is_active, v.created_at, v.updated_at, v.deleted_at, v.base_unit_id,
            CASE WHEN price.base_unit_id=v.base_unit_id THEN price.price_per_base_unit::text ELSE NULL END AS selling_price_per_base_unit
     FROM product_variants v
     LEFT JOIN product_variant_selling_prices price ON price.product_variant_id=v.id
     WHERE v.product_id = $1
       ${includeArchived ? "" : "AND v.deleted_at IS NULL"}
     ORDER BY v.created_at ASC`,
    [id],
  );

  const variants = variantsResult.rows;
  const variantIds = variants.map((variant) => variant.id);

  if (variantIds.length === 0) {
    return {
      ...product,
      variants: [],
    };
  }

  const [
    unitsResult,
    attributesResult,
    barcodesResult,
    medicinesResult,
  ] = await Promise.all([
    client.query(
      `SELECT pvu.product_variant_id, pvu.unit_id,
              u.code, u.name, u.symbol,
              pvu.conversion_factor,
              pvu.is_purchase_unit,
              pvu.is_sale_unit,
              CASE WHEN price.base_unit_id=v.base_unit_id THEN round(price.price_per_base_unit*pvu.conversion_factor,4)::text ELSE NULL END AS calculated_selling_price
       FROM product_variant_units pvu
       JOIN units u ON u.id = pvu.unit_id
       JOIN product_variants v ON v.id=pvu.product_variant_id
       LEFT JOIN product_variant_selling_prices price ON price.product_variant_id=v.id
       WHERE pvu.product_variant_id = ANY($1::uuid[])
       ORDER BY u.name`,
      [variantIds],
    ),

    client.query(
      `SELECT vav.product_variant_id,
              vav.attribute_definition_id,
              pad.name,
              pad.data_type,
              pad.unit_label,
              vav.value_text
       FROM product_variant_attribute_values vav
       JOIN product_attribute_definitions pad
         ON pad.id = vav.attribute_definition_id
       WHERE vav.product_variant_id = ANY($1::uuid[])
       ORDER BY pad.name`,
      [variantIds],
    ),

    client.query(
      `SELECT id, product_variant_id, barcode_value,
              barcode_type, is_primary
       FROM product_barcodes
       WHERE product_variant_id = ANY($1::uuid[])
         AND deleted_at IS NULL
       ORDER BY is_primary DESC, barcode_value`,
      [variantIds],
    ),

    client.query(
      `SELECT m.id, m.product_variant_id,
              m.product_code, m.brand_name,
              m.generic_name_id,
              gn.name AS generic_name,
              m.strength_id,
              ms.name AS strength,
              m.dosage_form_id,
              df.name AS dosage_form,
              m.manufacturer_id,
              mf.name AS manufacturer,
              m.category_id,
              mc.name AS category,
              m.is_active
       FROM medicines m
       LEFT JOIN generic_names gn ON gn.id = m.generic_name_id
       JOIN medicine_strengths ms ON ms.id = m.strength_id
       JOIN dosage_forms df ON df.id = m.dosage_form_id
       LEFT JOIN manufacturers mf ON mf.id = m.manufacturer_id
       LEFT JOIN medicine_categories mc ON mc.id = m.category_id
       WHERE m.product_variant_id = ANY($1::uuid[])`,
      [variantIds],
    ),
  ]);

  const enrichedVariants: ProductVariantDetail[] = variants.map(
    (variant) => ({
      ...variant,

      units: unitsResult.rows.filter(
        (row) => row.product_variant_id === variant.id,
      ),

      attributes: attributesResult.rows.filter(
        (row) => row.product_variant_id === variant.id,
      ),

      barcodes: barcodesResult.rows.filter(
        (row) => row.product_variant_id === variant.id,
      ),

      medicine:
        medicinesResult.rows.find(
          (row) => row.product_variant_id === variant.id,
        ) ?? null,
    }),
  );

  return {
    ...product,
    variants: enrichedVariants,
  };
}

// ---------------------------------------------------------
// CREATE PRODUCT
// ---------------------------------------------------------

export async function createProduct(
  input: CreateProductInput,
): Promise<string> {
  return withTransaction(client => createProductInTransaction(client, input));
}

export async function createProductInTransaction(client: PoolClient, input: CreateProductInput): Promise<string> {
    const references = await validateProductReferences(
      client,
      input.product.category_id,
      input.product.brand_id ?? null,
      input.productType,
    );

    if (
      input.productType === "MEDICINE" &&
      !references.brandName
    ) {
      fail("MEDICINE_BRAND_REQUIRED");
    }

    const productResult = await client.query<{ id: string }>(
      `INSERT INTO products
         (category_id, brand_id, name, description)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [
        input.product.category_id,
        input.product.brand_id ?? null,
        input.product.name,
        input.product.description ?? null,
      ],
    );

    const productId = productResult.rows[0]?.id;

    if (!productId) {
      throw new Error("PRODUCT_INSERT_FAILED");
    }

    await insertVariant(
      client,
      productId,
      input.product.name,
      input.product.category_id,
      references.brandName,
      input.productType,
      input.variant,
      input.productType === "MEDICINE"
        ? input.medicine
        : undefined,
    );

    return productId;
}

// ---------------------------------------------------------
// ADD VARIANT TO EXISTING PRODUCT
// ---------------------------------------------------------

export async function addProductVariant(
  productId: string,
  input: AddProductVariantInput,
): Promise<string> {
  return withTransaction(async (client) => {
    const productResult = await client.query<{
      id: string;
      name: string;
      category_id: string | null;
      brand_id: string | null;
      brand_name: string | null;
      product_type: "MEDICINE" | "GENERAL";
    }>(
      `SELECT p.id,
              p.name,
              p.category_id,
              p.brand_id,
              b.name AS brand_name,
              CASE WHEN EXISTS (
                SELECT 1
                FROM medicines m
                JOIN product_variants pv
                  ON pv.id = m.product_variant_id
                WHERE pv.product_id = p.id
              ) THEN 'MEDICINE' ELSE 'GENERAL' END AS product_type
       FROM products p
       LEFT JOIN brands b ON b.id = p.brand_id
       WHERE p.id = $1
         AND p.deleted_at IS NULL
         AND p.is_active = TRUE
       FOR UPDATE OF p`,
      [productId],
    );

    const product = productResult.rows[0];

    if (!product) {
      fail("PRODUCT_NOT_FOUND");
    }

    if (product.product_type !== input.productType) {
      fail("PRODUCT_TYPE_MISMATCH");
    }

    await insertVariant(
      client,
      productId,
      product.name,
      product.category_id,
      product.brand_name,
      input.productType,
      input.variant,
      input.productType === "MEDICINE"
        ? input.medicine
        : undefined,
    );

    return productId;
  });
}

// ---------------------------------------------------------
// LIST PRODUCTS
// ---------------------------------------------------------

export async function listProducts(
  params: ProductListQuery,
): Promise<ProductListResult> {
  const conditions = ["p.deleted_at IS NULL"];
  const values: unknown[] = [];

  const add = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };

  if (params.search) {
    const searchParam = add(`%${params.search}%`);

    conditions.push(
      `(p.name ILIKE ${searchParam}
        OR COALESCE(b.name, '') ILIKE ${searchParam}
        OR EXISTS (
          SELECT 1
          FROM product_variants pv
          WHERE pv.product_id = p.id
            AND pv.deleted_at IS NULL
            AND (
              pv.sku_code ILIKE ${searchParam}
              OR pv.variant_name ILIKE ${searchParam}
            )
        )
        OR EXISTS (
          SELECT 1
          FROM product_variants pv
          JOIN product_barcodes pb
            ON pb.product_variant_id = pv.id
          WHERE pv.product_id = p.id
            AND pv.deleted_at IS NULL
            AND pb.deleted_at IS NULL
            AND pb.barcode_value ILIKE ${searchParam}
        ))`,
    );
  }

  if (params.status !== "all") {
    conditions.push(
      `p.is_active = ${add(params.status === "active")}`,
    );
  }

  if (params.category_id) {
    conditions.push(
      `p.category_id = ${add(params.category_id)}`,
    );
  }

  if (params.brand_id) {
    conditions.push(
      `p.brand_id = ${add(params.brand_id)}`,
    );
  }

  if (params.product_type !== "all") {
    const medicineExists = `EXISTS (
      SELECT 1
      FROM medicines m
      JOIN product_variants pv
        ON pv.id = m.product_variant_id
      WHERE pv.product_id = p.id
    )`;

    conditions.push(
      params.product_type === "MEDICINE"
        ? medicineExists
        : `NOT ${medicineExists}`,
    );
  }

  const whereClause = conditions.join(" AND ");
  const countValues = [...values];

  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE ${whereClause}`,
    countValues,
  );

  const limitParameter = add(params.limit);
  const offsetParameter = add(
    (params.page - 1) * params.limit,
  );

  const rowsResult = await pool.query<ProductRow>(
    `SELECT p.id,
            p.category_id,
            p.brand_id,
            p.name,
            p.description,
            p.is_active,
            p.created_at,
            p.updated_at,
            p.deleted_at,
            pc.name AS category_name,
            d.name AS department_name,
            b.name AS brand_name,
            CASE WHEN EXISTS (
              SELECT 1
              FROM medicines m
              JOIN product_variants pv
                ON pv.id = m.product_variant_id
              WHERE pv.product_id = p.id
            ) THEN 'MEDICINE' ELSE 'GENERAL' END AS product_type,
            (
              SELECT COUNT(*)::int
              FROM product_variants pv
              WHERE pv.product_id = p.id
                AND pv.deleted_at IS NULL
            ) AS variant_count
     FROM products p
     LEFT JOIN product_categories pc ON pc.id = p.category_id
     LEFT JOIN departments d ON d.id = pc.department_id
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE ${whereClause}
     ORDER BY p.name ASC
     LIMIT ${limitParameter}
     OFFSET ${offsetParameter}`,
    values,
  );

  return {
    data: rowsResult.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

// ---------------------------------------------------------
// FIND PRODUCT BY ID
// ---------------------------------------------------------

export async function findProductById(
  id: string,
): Promise<ProductDetails | null> {
  const client = await pool.connect();

  try {
    return await getProductDetailsWithClient(client, id);
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------
// UPDATE PRODUCT
// ---------------------------------------------------------

export async function updateProduct(
  id: string,
  input: UpdateProductInput,
): Promise<ProductDetails | null> {
  await withTransaction((client) => updateProductInTransaction(client, id, input));
  return findProductById(id);
}

// The caller owns the transaction so a future combined editor can include
// product, unit, and attribute updates in the same commit or rollback.
export async function updateProductInTransaction(
  client: PoolClient,
  id: string,
  input: UpdateProductInput,
): Promise<void> {
    const currentResult = await client.query<{
      id: string;
      name: string;
      category_id: string;
      brand_id: string | null;
      is_medicine: boolean;
    }>(
      `SELECT p.id, p.name,
              p.category_id,
              p.brand_id,
              EXISTS (
                SELECT 1
                FROM product_variants pv
                JOIN medicines m
                  ON m.product_variant_id = pv.id
                WHERE pv.product_id = p.id
              ) AS is_medicine
       FROM products p
       WHERE p.id = $1
         AND p.deleted_at IS NULL
       FOR UPDATE OF p`,
      [id],
    );

    const current = currentResult.rows[0];

    if (!current) {
      fail("PRODUCT_NOT_FOUND");
    }

    const categoryId = input.category_id ?? current.category_id;

    let brandId = current.brand_id;
    let brandName: string | null = null;

    if (Object.hasOwn(input, "brand_id")) {
      brandId = input.brand_id ?? null;

      if (brandId) {
        const brandResult = await client.query<{ name: string }>(
          `SELECT name
           FROM brands
           WHERE id = $1
             AND is_active = TRUE
             AND deleted_at IS NULL`,
          [brandId],
        );

        brandName = brandResult.rows[0]?.name ?? null;

        if (!brandName) {
          fail("PRODUCT_BRAND_INVALID");
        }
      }
    } else if (brandId) {
      const brandResult = await client.query<{ name: string }>(
        `SELECT name
         FROM brands
         WHERE id = $1`,
        [brandId],
      );

      brandName = brandResult.rows[0]?.name ?? null;
    }

    if (current.is_medicine && !brandName) {
      fail("MEDICINE_BRAND_REQUIRED");
    }

    const productType = current.is_medicine ? "MEDICINE" : "GENERAL";
    if (categoryId !== current.category_id || brandId !== current.brand_id) {
      await validateProductReferences(client, categoryId, brandId, productType);
    }

    // Validate a changed category.
    if (categoryId !== current.category_id) {
      await validateProductReferences(client, categoryId, null);

      // Do not allow a category change that makes existing
      // category-specific attributes invalid.
      const incompatibleAttributes = await client.query<{ exists: boolean }>(
        `SELECT EXISTS (
           SELECT 1
           FROM product_variant_attribute_values vav
           JOIN product_variants pv
             ON pv.id = vav.product_variant_id
           JOIN product_attribute_definitions pad
             ON pad.id = vav.attribute_definition_id
           WHERE pv.product_id = $1
             AND pv.deleted_at IS NULL
             AND pad.deleted_at IS NULL
             AND pad.category_id IS NOT NULL
             AND pad.category_id <> $2
         ) AS exists`,
        [id, categoryId],
      );

      if (incompatibleAttributes.rows[0]?.exists) {
        fail("PRODUCT_CATEGORY_INCOMPATIBLE_WITH_VARIANT_ATTRIBUTES");
      }
    }

    await client.query(
      `UPDATE products
       SET category_id = $2,
           name = COALESCE($3, name),
           brand_id = CASE
             WHEN $4::boolean THEN $5::uuid
             ELSE brand_id
           END,
           description = CASE
             WHEN $6::boolean THEN $7::text
             ELSE description
           END,
           updated_at = NOW()
       WHERE id = $1`,
      [
        id,
        categoryId,
        input.name ?? null,
        Object.hasOwn(input, "brand_id"),
        brandId,
        Object.hasOwn(input, "description"),
        input.description ?? null,
      ],
    );

    if (!current.is_medicine && input.name && input.name !== current.name) {
      const variants = await client.query<{id:string;variant_name:string;sku_code:string}>(
        "SELECT id, variant_name, sku_code FROM product_variants WHERE product_id=$1 ORDER BY id FOR UPDATE", [id],
      );
      for (const variant of variants.rows) {
        const sku = await updatedGeneralSku(client, input.name, variant.variant_name, variant.sku_code);
        if (sku !== variant.sku_code) {
          await client.query("UPDATE product_variants SET sku_code=$2,updated_at=NOW() WHERE id=$1", [variant.id,sku]);
          await createAuditLog(client,{tableName:"product_variants",recordId:variant.id,action:"UPDATE",oldValues:{sku_code:variant.sku_code},newValues:{sku_code:sku,reason:"Product name changed"}});
        }
      }
    }

    // Keep medicine brand_name synchronized with the product brand.
    if (current.is_medicine && brandName) {
      await client.query(
        `UPDATE medicines
         SET brand_name = $2,
             updated_at = NOW()
         WHERE product_variant_id IN (
           SELECT id
           FROM product_variants
           WHERE product_id = $1
         )`,
        [id, brandName],
      );
    }
}

// ---------------------------------------------------------
// ACTIVATE / DEACTIVATE PRODUCT
// ---------------------------------------------------------

export async function setProductActive(
  id: string,
  isActive: boolean,
): Promise<ProductDetails | null> {
  return withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      `UPDATE products
       SET is_active = $2,
           updated_at = NOW()
       WHERE id = $1
         AND deleted_at IS NULL
         AND is_active <> $2
       RETURNING id`,
      [id, isActive],
    );

    if (result.rowCount === 0) {
      return null;
    }

    await client.query(
      `UPDATE product_variants
       SET is_active = $2,
           updated_at = NOW()
       WHERE product_id = $1
         AND deleted_at IS NULL`,
      [id, isActive],
    );

    await client.query(
      `UPDATE medicines
       SET is_active = $2,
           updated_at = NOW()
       WHERE product_variant_id IN (
         SELECT id
         FROM product_variants
         WHERE product_id = $1
       )
       AND deleted_at IS NULL`,
      [id, isActive],
    );

    return getProductDetailsWithClient(client, id);
  });
}

// ---------------------------------------------------------
// ARCHIVE PRODUCT
// ---------------------------------------------------------

export async function archiveProduct(
  id: string,
): Promise<ProductDetails | null> {
  return withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      `UPDATE products
       SET deleted_at = NOW(),
           is_active = FALSE,
           updated_at = NOW()
       WHERE id = $1
         AND deleted_at IS NULL
       RETURNING id`,
      [id],
    );

    if (!result.rows[0]) {
      return null;
    }

    await client.query(
      `UPDATE product_variants
       SET deleted_at = NOW(),
           is_active = FALSE,
           updated_at = NOW()
       WHERE product_id = $1
         AND deleted_at IS NULL`,
      [id],
    );

    await client.query(
      `UPDATE medicines
       SET deleted_at = NOW(),
           is_active = FALSE,
           updated_at = NOW()
       WHERE product_variant_id IN (
         SELECT id
         FROM product_variants
         WHERE product_id = $1
       )
       AND deleted_at IS NULL`,
      [id],
    );

    return getProductDetailsWithClient(client, id, true);
  });
}

// ---------------------------------------------------------
// LIST ARCHIVED PRODUCTS
// ---------------------------------------------------------

export async function listArchivedProducts(
  search: string,
  page: number,
  limit: number,
): Promise<ProductListResult> {
  const offset = (page - 1) * limit;
  const searchPattern = `%${search}%`;

  const searchCondition = `(
    p.name ILIKE $1
    OR COALESCE(b.name, '') ILIKE $1
    OR EXISTS (
      SELECT 1
      FROM product_variants pv
      WHERE pv.product_id = p.id
        AND (
          pv.sku_code ILIKE $1
          OR pv.variant_name ILIKE $1
        )
    )
    OR EXISTS (
      SELECT 1
      FROM product_variants pv
      JOIN product_barcodes pb
        ON pb.product_variant_id = pv.id
      WHERE pv.product_id = p.id
        AND pb.deleted_at IS NULL
        AND pb.barcode_value ILIKE $1
    )
  )`;

  const countResult = await pool.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total
     FROM products p
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE p.deleted_at IS NOT NULL
       AND ${searchCondition}`,
    [searchPattern],
  );

  const rowsResult = await pool.query<ProductRow>(
    `SELECT p.id,
            p.category_id,
            p.brand_id,
            p.name,
            p.description,
            p.is_active,
            p.created_at,
            p.updated_at,
            p.deleted_at,
            pc.name AS category_name,
            d.name AS department_name,
            b.name AS brand_name,
            CASE WHEN EXISTS (
              SELECT 1
              FROM medicines m
              JOIN product_variants pv
                ON pv.id = m.product_variant_id
              WHERE pv.product_id = p.id
            ) THEN 'MEDICINE' ELSE 'GENERAL' END AS product_type,
            (
              SELECT COUNT(*)::int
              FROM product_variants pv
              WHERE pv.product_id = p.id
            ) AS variant_count
     FROM products p
     LEFT JOIN product_categories pc ON pc.id = p.category_id
     LEFT JOIN departments d ON d.id = pc.department_id
     LEFT JOIN brands b ON b.id = p.brand_id
     WHERE p.deleted_at IS NOT NULL
       AND ${searchCondition}
     ORDER BY p.deleted_at DESC
     LIMIT $2 OFFSET $3`,
    [searchPattern, limit, offset],
  );

  return {
    data: rowsResult.rows,
    total: countResult.rows[0]?.total ?? 0,
  };
}

// ---------------------------------------------------------
// RESTORE PRODUCT
// ---------------------------------------------------------

export async function restoreProduct(
  id: string,
): Promise<ProductDetails | null> {
  return withTransaction(async (client) => {
    const result = await client.query<{ id: string }>(
      `UPDATE products
       SET deleted_at = NULL,
           is_active = TRUE,
           updated_at = NOW()
       WHERE id = $1
         AND deleted_at IS NOT NULL
       RETURNING id`,
      [id],
    );

    if (!result.rows[0]) {
      return null;
    }

    await client.query(
      `UPDATE product_variants
       SET deleted_at = NULL,
           is_active = TRUE,
           updated_at = NOW()
       WHERE product_id = $1
         AND deleted_at IS NOT NULL`,
      [id],
    );

    await client.query(
      `UPDATE medicines
       SET deleted_at = NULL,
           is_active = TRUE,
           updated_at = NOW()
       WHERE product_variant_id IN (
         SELECT id
         FROM product_variants
         WHERE product_id = $1
       )
       AND deleted_at IS NOT NULL`,
      [id],
    );

    return getProductDetailsWithClient(client, id);
  });
}
