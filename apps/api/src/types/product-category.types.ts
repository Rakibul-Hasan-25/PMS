import type { QueryResultRow } from "pg";

export interface ProductCategoryRow extends QueryResultRow {
  id: string;
  department_id: string;
  department_name: string;
  parent_id: string | null;
  parent_name: string | null;
  code: string | null;
  name: string;
  product_type: "GENERAL" | "MEDICINE" | "BOTH";
  description: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export interface ProductCategoryListResult {
  data: ProductCategoryRow[];
  total: number;
}
