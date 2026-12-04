
import type { QueryResultRow } from "pg";

export interface DosageFormRow extends QueryResultRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: Date;
}

export interface DeletedDosageFormRow extends QueryResultRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: Date;
  deleted_at: Date;
  deleted_by: string | null;
}
