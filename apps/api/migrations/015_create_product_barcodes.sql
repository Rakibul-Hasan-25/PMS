
-- =========================================================
-- 015: Product variant barcodes
--
-- Barcodes identify sellable product variants.
-- Legacy medicine barcodes are preserved and migrated.
-- =========================================================


-- 1. Barcode master
CREATE TABLE product_barcodes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL
        REFERENCES product_variants(id) ON DELETE RESTRICT,

    barcode_value TEXT NOT NULL,

    barcode_type TEXT NOT NULL DEFAULT 'LEGACY'
        CHECK (
            barcode_type IN (
                'MANUFACTURER',
                'INTERNAL',
                'LEGACY'
            )
        ),

    is_primary BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,

    CONSTRAINT product_barcodes_nonempty_check
        CHECK (BTRIM(barcode_value) <> '')
);


-- 2. Enforce globally unique active barcode values.
CREATE UNIQUE INDEX product_barcodes_value_unique
ON product_barcodes (UPPER(BTRIM(barcode_value)))
WHERE deleted_at IS NULL;


-- 3. Only one active primary barcode per variant.
CREATE UNIQUE INDEX product_barcodes_primary_unique
ON product_barcodes (product_variant_id)
WHERE is_primary = TRUE
  AND deleted_at IS NULL;


-- 4. Fast lookup by product variant.
CREATE INDEX product_barcodes_variant_idx
ON product_barcodes (product_variant_id);


-- 5. Migrate existing medicine barcodes.
-- Their original source/type is unknown, so classify them as LEGACY.
INSERT INTO product_barcodes (
    product_variant_id,
    barcode_value,
    barcode_type,
    is_primary
)
SELECT
    product_variant_id,
    BTRIM(barcode),
    'LEGACY',
    TRUE
FROM medicines
WHERE barcode IS NOT NULL
  AND BTRIM(barcode) <> '';
