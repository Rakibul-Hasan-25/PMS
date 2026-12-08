-- One current selling price per base unit. Purchase and sale lines retain
-- their own price and conversion snapshots for historical accuracy.
CREATE TABLE product_variant_selling_prices (
    product_variant_id UUID PRIMARY KEY REFERENCES product_variants(id) ON DELETE RESTRICT,
    base_unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
    price_per_base_unit NUMERIC(40,12) NOT NULL CHECK (price_per_base_unit > 0),
    updated_by TEXT REFERENCES "user"(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
