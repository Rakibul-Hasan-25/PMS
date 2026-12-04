
-- =========================================================
-- 014: Integrate existing medicines with the unified catalogue
--
-- Preserve existing medicine IDs and medicine-specific data.
-- Each medicine becomes a product variant.
-- Medicines sharing a brand name share a parent product.
-- =========================================================


-- 1. Allow multiple variants to have the same display name.
-- SKU codes remain globally unique.
DROP INDEX IF EXISTS product_variants_name_unique;

CREATE INDEX product_variants_name_idx
ON product_variants (product_id, LOWER(variant_name));


-- 2. Ensure a parent product is unique by brand and name.
CREATE UNIQUE INDEX products_brand_name_unique
ON products (brand_id, LOWER(name))
WHERE brand_id IS NOT NULL
  AND deleted_at IS NULL;

CREATE UNIQUE INDEX products_unbranded_name_unique
ON products (LOWER(name))
WHERE brand_id IS NULL
  AND deleted_at IS NULL;


-- 3. Add existing medicine brand names to the brand master.
INSERT INTO brands (name)
SELECT DISTINCT BTRIM(brand_name)
FROM medicines
WHERE NULLIF(BTRIM(brand_name), '') IS NOT NULL
ON CONFLICT DO NOTHING;


-- 4. Create parent products for existing medicine brands.
INSERT INTO products (
    brand_id,
    name,
    description
)
SELECT DISTINCT
    b.id,
    COALESCE(
        NULLIF(BTRIM(m.brand_name), ''),
        'Unbranded medicine'
    ),
    'Imported from the existing medicine catalogue'
FROM medicines m
LEFT JOIN brands b
    ON LOWER(b.name) = LOWER(NULLIF(BTRIM(m.brand_name), ''))
ON CONFLICT DO NOTHING;


-- 5. Add the product variant reference to medicines.
ALTER TABLE medicines
ADD COLUMN product_variant_id UUID;


-- 6. Create one product variant for each existing medicine.
-- The existing medicine UUID is reused as the variant UUID.
INSERT INTO product_variants (
    id,
    product_id,
    variant_name,
    sku_code,
    tracking_policy
)
SELECT
    m.id,
    p.id,
    CONCAT_WS(
        ' ',
        s.name,
        df.name
    ),
    m.product_code,
    'BATCH_EXPIRY'
FROM medicines m
JOIN medicine_strengths s
    ON s.id = m.strength_id
JOIN dosage_forms df
    ON df.id = m.dosage_form_id
LEFT JOIN brands b
    ON LOWER(b.name) = LOWER(NULLIF(BTRIM(m.brand_name), ''))
JOIN products p
    ON p.brand_id IS NOT DISTINCT FROM b.id
   AND LOWER(p.name) = LOWER(
       COALESCE(
           NULLIF(BTRIM(m.brand_name), ''),
           'Unbranded medicine'
       )
   );


-- 7. Link each medicine to its corresponding product variant.
UPDATE medicines
SET product_variant_id = id;


-- 8. Require every medicine to have a product variant.
ALTER TABLE medicines
ALTER COLUMN product_variant_id SET NOT NULL;


-- 9. Prevent one variant from being assigned to multiple medicines.
CREATE UNIQUE INDEX medicines_product_variant_unique
ON medicines (product_variant_id);


-- 10. Enforce referential integrity.
ALTER TABLE medicines
ADD CONSTRAINT medicines_product_variant_fk
FOREIGN KEY (product_variant_id)
REFERENCES product_variants(id)
ON DELETE RESTRICT;


-- 11. Supporting index.
CREATE INDEX medicines_product_variant_lookup_idx
ON medicines (product_variant_id);
