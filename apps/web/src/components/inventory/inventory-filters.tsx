"use client";

import { useEffect, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { inventoryGet, inventoryPaths, type InventoryRow } from "@/lib/inventory/api";
import { getProductById, getProducts } from "@/lib/products/api";
import type { Product, ProductVariant } from "@/lib/products/types";

type Props = {
  sectionId: string;
  filters: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
};

const PRODUCT_SECTIONS = new Set(["balances", "batches", "serials", "movements", "fefo", "movement-report", "valuation", "reorder"]);
const LOCATION_SECTIONS = new Set(["balances", "serials", "movements", "low-stock", "expiry", "fefo", "movement-report", "valuation", "reorder"]);

function selectClass() {
  return "h-9 w-full min-w-36 rounded-md border border-input bg-background px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
}

export function InventoryFilters({ sectionId, filters, onChange }: Props) {
  const prefix = useId();
  const needsProduct = PRODUCT_SECTIONS.has(sectionId);
  const needsLocation = LOCATION_SECTIONS.has(sectionId);
  const [products, setProducts] = useState<Product[]>([]);
  const [locations, setLocations] = useState<InventoryRow[]>([]);
  const [selectedProduct, setSelectedProduct] = useState("");
  const [variants, setVariants] = useState<ProductVariant[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [loadingVariants, setLoadingVariants] = useState(false);
  const [productError, setProductError] = useState("");
  const [locationError, setLocationError] = useState("");

  useEffect(() => {
    if (!needsProduct) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingProducts(true);
      setProductError("");
      try {
        const response = await getProducts({ search: productSearch.trim(), status: "active", page: 1, limit: 100 });
        if (active) setProducts(response.data);
      } catch {
        if (active) { setProducts([]); setProductError("Products could not be loaded. Check your connection and product access."); }
      } finally {
        if (active) setLoadingProducts(false);
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [needsProduct, productSearch]);

  useEffect(() => {
    if (!needsLocation) return;
    let active = true;
    async function loadLocations() {
      const items: InventoryRow[] = [];
      let page = 1;
      let totalPages = 1;
      do {
        const response = await inventoryGet(inventoryPaths.locations, { status: "active", page, limit: 100 });
        if (!active) return;
        if (Array.isArray(response.data)) items.push(...response.data);
        totalPages = response.pagination?.totalPages ?? 1;
        page += 1;
      } while (page <= totalPages);
      if (active) setLocations(items);
    }
    loadLocations()
      .catch(() => { if (active) setLocationError("Locations could not be loaded. Check your connection and inventory access."); });
    return () => { active = false; };
  }, [needsLocation]);

  useEffect(() => {
    if (!needsProduct || !selectedProduct) return;
    let active = true;
    getProductById(selectedProduct)
      .then(response => { if (active) setVariants((response.data.variants ?? []).filter(variant => variant.is_active && !variant.deleted_at)); })
      .catch(() => { if (active) { setVariants([]); setProductError("Variants could not be loaded for this product."); } })
      .finally(() => { if (active) setLoadingVariants(false); });
    return () => { active = false; };
  }, [needsProduct, selectedProduct]);

  function change(key: string, value: string) {
    const next = { ...filters };
    if (value) next[key] = value;
    else delete next[key];
    onChange(next);
  }

  function chooseProduct(value: string) {
    setSelectedProduct(value);
    setVariants([]);
    setLoadingVariants(Boolean(value));
    setProductError("");
    change("product_variant_id", "");
  }

  if (!needsProduct && !needsLocation && sectionId !== "expiry") return null;

  return (
    <div className="flex flex-wrap items-end gap-3">
      {needsProduct && <>
        <div className="w-44">
          <label htmlFor={`${prefix}-product-search`} className="mb-1 block text-xs font-medium text-muted-foreground">Find product</label>
          <Input id={`${prefix}-product-search`} value={productSearch} onChange={event => setProductSearch(event.target.value)} placeholder="Name or SKU" />
        </div>
        <div className="w-48">
          <label htmlFor={`${prefix}-product`} className="mb-1 block text-xs font-medium text-muted-foreground">Product</label>
          <select id={`${prefix}-product`} className={selectClass()} value={selectedProduct} onChange={event => chooseProduct(event.target.value)}>
            <option value="">{loadingProducts ? "Loading products…" : "Choose product"}</option>
            {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
          </select>
        </div>
        <div className="w-48">
          <label htmlFor={`${prefix}-variant`} className="mb-1 block text-xs font-medium text-muted-foreground">Variant{sectionId === "fefo" ? " (required)" : ""}</label>
          <select id={`${prefix}-variant`} className={selectClass()} value={filters.product_variant_id ?? ""} disabled={!selectedProduct || loadingVariants} onChange={event => change("product_variant_id", event.target.value)}>
            <option value="">{loadingVariants ? "Loading variants…" : selectedProduct ? "All variants" : "Choose a product first"}</option>
            {variants.map(variant => <option key={variant.id} value={variant.id}>{variant.variant_name} ({variant.sku_code})</option>)}
          </select>
        </div>
        {productError && <p role="status" className="w-full text-xs text-destructive">{productError}</p>}
      </>}
      {needsLocation && <div className="w-44">
        <label htmlFor={`${prefix}-location`} className="mb-1 block text-xs font-medium text-muted-foreground">Location</label>
        <select id={`${prefix}-location`} className={selectClass()} value={filters.location_id ?? ""} onChange={event => change("location_id", event.target.value)}>
          <option value="">All locations</option>
          {locations.map(location => <option key={String(location.id)} value={String(location.id)}>{String(location.name ?? location.code ?? "Location")}</option>)}
        </select>
        {locationError && <p role="status" className="mt-1 text-xs text-destructive">{locationError}</p>}
      </div>}
      {sectionId === "expiry" && <div className="w-28">
        <label htmlFor={`${prefix}-days`} className="mb-1 block text-xs font-medium text-muted-foreground">Within days</label>
        <Input id={`${prefix}-days`} type="number" min={0} max={365} value={filters.days ?? "90"} onChange={event => change("days", event.target.value)} />
      </div>}
      {sectionId === "movement-report" && <>
        <div className="w-44"><label htmlFor={`${prefix}-from`} className="mb-1 block text-xs font-medium text-muted-foreground">From</label><Input id={`${prefix}-from`} type="datetime-local" value={filters.from ?? ""} onChange={event => change("from", event.target.value)} /></div>
        <div className="w-44"><label htmlFor={`${prefix}-to`} className="mb-1 block text-xs font-medium text-muted-foreground">Before</label><Input id={`${prefix}-to`} type="datetime-local" value={filters.to ?? ""} onChange={event => change("to", event.target.value)} /></div>
      </>}
    </div>
  );
}
