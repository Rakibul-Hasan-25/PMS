import type { QueryResultRow } from "pg";

export type ProductAttributeDataType =
  | "TEXT"
  | "NUMBER"
  | "BOOLEAN"
  | "DATE";

export interface ProductAttributeDefinitionRow extends QueryResultRow {
  id: string;
  category_id: string | null;
  category_name: string | null;
  name: string;
  data_type: ProductAttributeDataType;
  unit_label: string | null;
  is_required: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export interface ProductAttributeDefinitionListResult {
  data: ProductAttributeDefinitionRow[];
  total: number;
}