ALTER TABLE product_categories ADD COLUMN product_type TEXT NOT NULL DEFAULT 'BOTH'
  CHECK (product_type IN ('GENERAL','MEDICINE','BOTH'));

-- Infer from existing products; preserve mixed categories. Recognizable empty
-- categories get a useful default, while ambiguous empty categories stay shared.
WITH usage AS (
 SELECT p.category_id,
   bool_or(EXISTS (SELECT 1 FROM product_variants v JOIN medicines m ON m.product_variant_id=v.id WHERE v.product_id=p.id)) AS has_medicine,
   bool_or(NOT EXISTS (SELECT 1 FROM product_variants v JOIN medicines m ON m.product_variant_id=v.id WHERE v.product_id=p.id)) AS has_general
 FROM products p WHERE p.category_id IS NOT NULL GROUP BY p.category_id
)
UPDATE product_categories c SET product_type = CASE
 WHEN usage.has_medicine AND usage.has_general THEN 'BOTH'
 WHEN usage.has_medicine THEN 'MEDICINE' ELSE 'GENERAL' END
FROM usage WHERE usage.category_id=c.id;

UPDATE product_categories c SET product_type = CASE
 WHEN lower(trim(c.name)) IN ('medicine','medicines') THEN 'MEDICINE'
 WHEN lower(trim(c.name)) IN ('medical devices','medical device','healthcare products','health care products','surgical & dressing','vitamins & supplements') THEN 'GENERAL'
 ELSE 'BOTH' END
WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.category_id=c.id);
