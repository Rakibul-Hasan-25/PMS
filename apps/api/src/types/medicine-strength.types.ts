
import type { QueryResultRow } from "pg";

export interface MedicineStrengthRow extends QueryResultRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: Date;
}

export interface DeletedMedicineStrengthRow extends QueryResultRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: Date;
  deleted_at: Date;
  deleted_by: string | null;
}
