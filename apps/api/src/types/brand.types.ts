import type { QueryResultRow } from "pg";

export interface BrandRow extends QueryResultRow {
  id: string;
  name: string;
  description: string | null;
  product_type: "GENERAL" | "MEDICINE" | "BOTH";
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export interface BrandListResult {
  data: BrandRow[];
  total: number;
}
