
import type { QueryResultRow } from "pg";

export interface MedicineCategoryRow extends QueryResultRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: Date;
}

export interface DeletedMedicineCategoryRow extends QueryResultRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: Date;
  deleted_at: Date;
  deleted_by: string | null;
}
