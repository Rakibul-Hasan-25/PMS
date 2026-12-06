import { test } from "node:test";
import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { updatedGeneralSku } from "../src/utils/sku.js";

test("regenerates the descriptive SKU parts while preserving its suffix", async () => {
  const client = { query: () => { throw new Error("Unexpected sequence query"); } } as unknown as PoolClient;
  assert.equal(await updatedGeneralSku(client, "Jhalmuri", "Spicy 100 g", "JHALMURI-STANDARD-000005"), "JHALMURI-SPICY-100-G-000005");
  assert.equal(await updatedGeneralSku(client, "New name", "Spicy", "OLD-SPICY-000005"), "NEW-NAME-SPICY-000005");
});

test("allocates a suffix for legacy SKUs without one", async () => {
  const client = { query: async () => ({ rows: [{value:"42"}] }) } as unknown as PoolClient;
  assert.equal(await updatedGeneralSku(client, "Product", "Flavor", "LEGACY"), "PRODUCT-FLAVOR-000042");
});
