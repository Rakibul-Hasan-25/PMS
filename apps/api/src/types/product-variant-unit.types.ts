export interface ProductVariantUnitRow {
    id: string;
    product_variant_id: string;
    unit_id: string;
    unit_code: string;
    unit_name: string;
    unit_symbol: string | null;
    conversion_factor: string;
    is_purchase_unit: boolean;
    is_sale_unit: boolean;
    is_base_unit: boolean;
    created_at: string;
    updated_at: string;
  }
  
  export interface ProductVariantUnitContext {
    id: string;
    base_unit_id: string | null;
  }
  
  export interface UnitContext {
    id: string;
  }