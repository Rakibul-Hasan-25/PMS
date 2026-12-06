import type { PoolClient } from "pg";

function slug(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// Preserve the existing generated numeric suffix. Legacy SKUs without a
// numeric suffix receive a new sequence number on their first regeneration.
export async function updatedGeneralSku(client: PoolClient, productName: string, variantName: string, currentSku: string) {
  const product = slug(productName);
  const variant = slug(variantName);
  if (!product || !variant) throw new Error("SKU_GENERATION_FAILED");
  let suffix = currentSku.match(/-(\d+)$/)?.[1];
  if (!suffix) {
    const result = await client.query<{value:string}>("SELECT nextval('product_variant_sku_seq')::text AS value");
    suffix = result.rows[0]!.value.padStart(6, "0");
  }
  return `${product}-${variant}-${suffix}`;
}
