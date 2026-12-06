-- Source records are kept separately from the owner's sellable catalog. A
-- source row can exist even when its details are incomplete or duplicated.
CREATE TABLE medicine_reference_library (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_key TEXT NOT NULL,
    source_row INTEGER NOT NULL,
    registration_number TEXT,
    brand_name TEXT,
    generic_name TEXT,
    strength TEXT,
    dosage_form TEXT,
    manufacturer TEXT,
    source_record JSONB NOT NULL,
    product_id UUID REFERENCES products(id) ON DELETE RESTRICT,
    product_variant_id UUID REFERENCES product_variants(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (source_key, source_row)
);

CREATE INDEX medicine_reference_library_brand_idx ON medicine_reference_library (lower(brand_name));
CREATE INDEX medicine_reference_library_registration_idx ON medicine_reference_library (registration_number);
