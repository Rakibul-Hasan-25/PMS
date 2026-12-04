
-- =========================================================
-- 013: Units and product variant unit conversions
-- Conversion factor = number of base units in one selected unit.
-- Example: 1 strip = 10 tablets.
-- =========================================================


-- 1. Global unit master
CREATE TABLE units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    symbol TEXT,

    allows_fraction BOOLEAN NOT NULL DEFAULT FALSE,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX units_name_unique
ON units (LOWER(name))
WHERE deleted_at IS NULL;


-- 2. Add the designated base unit to each product variant.
-- It remains nullable during initial catalogue setup.
ALTER TABLE product_variants
ADD COLUMN base_unit_id UUID;


-- 3. Units allowed for each product variant

CREATE TABLE product_variant_units (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL
        REFERENCES product_variants(id) ON DELETE RESTRICT,

    unit_id UUID NOT NULL
        REFERENCES units(id) ON DELETE RESTRICT,

    conversion_factor NUMERIC(20, 8) NOT NULL
        CHECK (conversion_factor > 0),

    is_purchase_unit BOOLEAN NOT NULL DEFAULT TRUE,
    is_sale_unit BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT product_variant_units_unique
        UNIQUE (product_variant_id, unit_id),

    CONSTRAINT product_variant_units_usage_check
        CHECK (is_purchase_unit OR is_sale_unit)
);



-- 4. Ensure a variant's designated base unit is one of its
-- configured units.
ALTER TABLE product_variants
ADD CONSTRAINT product_variants_base_unit_fk
FOREIGN KEY (id, base_unit_id)
REFERENCES product_variant_units (product_variant_id, unit_id)
ON DELETE RESTRICT;


-- 5. Indexes
CREATE INDEX product_variant_units_unit_idx
ON product_variant_units (unit_id);

CREATE INDEX product_variant_units_purchase_idx
ON product_variant_units (product_variant_id)
WHERE is_purchase_unit = TRUE;

CREATE INDEX product_variant_units_sale_idx
ON product_variant_units (product_variant_id)
WHERE is_sale_unit = TRUE;

CREATE INDEX product_variants_base_unit_idx
ON product_variants (base_unit_id);
