export interface UnitRow {
    id: string;
    code: string;
    name: string;
    symbol: string | null;
    allows_fraction: boolean;
    is_active: boolean;
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
  }
  
  export interface UnitListResult {
    data: UnitRow[];
    total: number;
  }