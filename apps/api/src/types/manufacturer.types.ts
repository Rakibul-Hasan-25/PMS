
import type { QueryResultRow } from "pg";

export interface ManufacturerRow extends QueryResultRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: Date;
}

export interface DeletedManufacturerRow extends QueryResultRow {
  id: string;
  name: string;
  is_active: boolean;
  created_at: Date;
  deleted_at: Date;
  deleted_by: string | null;
}
