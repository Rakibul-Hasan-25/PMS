
import type { QueryResultRow } from "pg";

export interface MedicineRow extends QueryResultRow {
  id: string;
  product_code: string;
  brand_name: string;

  // Foreign-key references
  generic_name_id: string | null;
  strength_id: string;
  dosage_form_id: string;
  manufacturer_id: string | null;
  category_id: string | null;

  // Names retrieved through SQL JOINs
  generic_name: string | null;
  strength: string;
  dosage_form: string;
  manufacturer: string | null;
  category: string | null;

  barcode: string | null;
  is_active: boolean;

  created_at: Date;
  created_by: string | null;
  updated_at: Date;
  updated_by: string | null;
  deleted_at: Date | null;
  deleted_by: string | null;
}

export interface MasterRecord {
  id: string;
  name: string;
}

export interface CreateMedicineInput {
  product_code?: string | undefined;
  brand_name: string;

  generic_name_id?: string | null | undefined;
  strength_id: string;
  dosage_form_id: string;
  manufacturer_id?: string | null | undefined;
  category_id?: string | null | undefined;

  barcode?: string | null | undefined;
}

export interface UpdateMedicineInput {
  product_code?: string | undefined;
  brand_name?: string | undefined;

  generic_name_id?: string | null | undefined;
  strength_id?: string | undefined;
  dosage_form_id?: string | undefined;
  manufacturer_id?: string | null | undefined;
  category_id?: string | null | undefined;

  barcode?: string | null | undefined;
}

export interface MedicineRecordInput {
  product_code?: string | undefined;
  brand_name: string;

  generic_name_id: string | null;
  strength_id: string;
  dosage_form_id: string;
  manufacturer_id: string | null;
  category_id: string | null;

  barcode: string | null;
}

export interface MedicineUpdateRecord {
  product_code: string;
  brand_name: string;

  generic_name_id: string | null;
  strength_id: string;
  dosage_form_id: string;
  manufacturer_id: string | null;
  category_id: string | null;

  barcode: string | null;
}

export interface MedicineQueryParams {
  search: string;
  page: number;
  limit: number;
  include_inactive: boolean;
}

export interface MedicinePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface MedicineListResult {
  data: MedicineRow[];
  pagination: MedicinePagination;
}
