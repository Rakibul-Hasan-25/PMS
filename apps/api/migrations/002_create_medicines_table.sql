
BEGIN;

-- Generate sequential medicine product codes.
CREATE SEQUENCE medicine_product_code_seq
    START WITH 1
    INCREMENT BY 1
    NO CYCLE;


CREATE TABLE medicines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_code TEXT NOT NULL UNIQUE
        DEFAULT (
            'MED-' ||
            LPAD(NEXTVAL('medicine_product_code_seq')::TEXT, 6, '0')
        ),

    brand_name TEXT NOT NULL
        CHECK (
            brand_name = BTRIM(brand_name)
            AND brand_name <> ''
        ),

    generic_name_id UUID,
    strength_id UUID NOT NULL,
    dosage_form_id UUID NOT NULL,
    manufacturer_id UUID,
    category_id UUID,

    barcode TEXT
        CHECK (
            barcode IS NULL
            OR (barcode = BTRIM(barcode) AND barcode <> '')
        ),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by TEXT,
    deleted_at TIMESTAMPTZ,
    deleted_by TEXT,

    CONSTRAINT fk_medicines_generic_name
        FOREIGN KEY (generic_name_id)
        REFERENCES generic_names(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_medicines_strength
        FOREIGN KEY (strength_id)
        REFERENCES medicine_strengths(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_medicines_dosage_form
        FOREIGN KEY (dosage_form_id)
        REFERENCES dosage_forms(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_medicines_manufacturer
        FOREIGN KEY (manufacturer_id)
        REFERENCES manufacturers(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_medicines_category
        FOREIGN KEY (category_id)
        REFERENCES medicine_categories(id)
        ON DELETE RESTRICT
);


-- A non-empty barcode must be unique.
CREATE UNIQUE INDEX uq_medicines_barcode
ON medicines (barcode)
WHERE barcode IS NOT NULL;


-- Index foreign-key columns for efficient joins and lookups.
CREATE INDEX idx_medicines_generic_name
ON medicines (generic_name_id);

CREATE INDEX idx_medicines_strength
ON medicines (strength_id);

CREATE INDEX idx_medicines_dosage_form
ON medicines (dosage_form_id);

CREATE INDEX idx_medicines_manufacturer
ON medicines (manufacturer_id);

CREATE INDEX idx_medicines_category
ON medicines (category_id);


-- Index brand names for case-insensitive lookups.
CREATE INDEX idx_medicines_brand_name
ON medicines (LOWER(brand_name));

COMMIT;
