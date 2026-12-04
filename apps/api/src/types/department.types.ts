import type { QueryResultRow } from "pg";

export interface DepartmentRow extends QueryResultRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export interface DepartmentListResult {
  data: DepartmentRow[];
  total: number;
}