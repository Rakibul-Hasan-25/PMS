-- Reorder policy and quantities use the product variant's base unit.
CREATE TABLE inventory_reorder_levels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
    location_id UUID NOT NULL REFERENCES inventory_locations(id) ON DELETE RESTRICT,
    minimum_quantity NUMERIC(20, 8) NOT NULL CHECK (minimum_quantity >= 0),
    target_quantity NUMERIC(20, 8),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (product_variant_id, location_id),
    CHECK (target_quantity IS NULL OR target_quantity >= minimum_quantity)
);

CREATE INDEX inventory_reorder_levels_location_idx ON inventory_reorder_levels (location_id);
