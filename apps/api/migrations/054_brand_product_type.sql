-- Existing brands remain available to both product types until classified.
ALTER TABLE brands ADD COLUMN product_type TEXT NOT NULL DEFAULT 'BOTH'
  CHECK (product_type IN ('GENERAL', 'MEDICINE', 'BOTH'));

WITH usage AS (
  SELECT p.brand_id,
    bool_or(EXISTS (SELECT 1 FROM product_variants v JOIN medicines m ON m.product_variant_id = v.id WHERE v.product_id = p.id)) AS has_medicine,
    bool_or(NOT EXISTS (SELECT 1 FROM product_variants v JOIN medicines m ON m.product_variant_id = v.id WHERE v.product_id = p.id)) AS has_general
  FROM products p WHERE p.brand_id IS NOT NULL GROUP BY p.brand_id
)
UPDATE brands b SET product_type = CASE
  WHEN usage.has_medicine AND usage.has_general THEN 'BOTH'
  WHEN usage.has_medicine THEN 'MEDICINE' ELSE 'GENERAL' END
FROM usage WHERE b.id = usage.brand_id;
