import type { QueryResultRow } from "pg";

export type AttributeDataType =
  | "TEXT"
  | "NUMBER"
  | "BOOLEAN"
  | "DATE";

export interface ProductVariantAttributeValueRow extends QueryResultRow {
  id: string;
  product_variant_id: string;
  attribute_definition_id: string;
  attribute_name: string;
  data_type: AttributeDataType;
  unit_label: string | null;
  is_required: boolean;
  value_text: string;
  created_at: Date;
  updated_at: Date;
}

export interface ProductVariantAttributeValueInput {
  value_text: string;
}

export interface ProductVariantAttributeValueListResult {
  data: ProductVariantAttributeValueRow[];
  total: number;
}

export interface ProductVariantContext {
  id: string;
  category_id: string | null;
}

export interface AttributeDefinitionContext {
  id: string;
  category_id: string | null;
  name: string;
  data_type: AttributeDataType;
  is_required: boolean;
}