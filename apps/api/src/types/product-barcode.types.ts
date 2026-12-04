export type BarcodeType = "MANUFACTURER" | "INTERNAL" | "LEGACY";

export interface ProductBarcodeRow {
  id: string;
  product_variant_id: string;
  barcode_value: string;
  barcode_type: BarcodeType;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProductBarcodeLookupRow extends ProductBarcodeRow {
  product_id: string;
  product_name: string;
  variant_name: string | null;
  sku_code: string | null;
  category_id: string | null;
  brand_id: string | null;
}