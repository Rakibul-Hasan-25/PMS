import type { QueryResultRow } from "pg";

export type ProductType = "MEDICINE" | "GENERAL";

export interface ProductRow extends QueryResultRow {
  id: string;
  category_id: string | null;
  brand_id: string | null;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
  category_name?: string | null;
  department_name?: string | null;
  brand_name?: string | null;
  product_type?: ProductType;
  variant_count?: number;
}

export interface ProductVariantRow extends QueryResultRow {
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
}

export interface ProductDetails extends ProductRow {
    variants: unknown[];
  }

export interface ProductListResult {
  data: ProductRow[];
  total: number;
}