-- =========================================================
-- 040: Seed global product units and product permissions
--
-- Migration 013 created the unit tables but did not seed them.
-- This migration adds reusable unit definitions and connects
-- existing tablet medicines to TABLET as their base unit.
-- Product-specific conversion factors remain variant-specific.
-- =========================================================

-- 1. Seed commonly used stock / sales units.
-- Conversion factors are deliberately NOT defined globally.
INSERT INTO units (code, name, symbol, allows_fraction)
VALUES
    ('PCS',    'Piece',       'pc',   FALSE),
    ('TAB',    'Tablet',      'tab',  FALSE),
    ('CAP',    'Capsule',     'cap',  FALSE),
    ('STRIP',  'Strip',       NULL,  FALSE),
    ('BLISTER','Blister',     NULL,  FALSE),
    ('BOX',    'Box',         NULL,  FALSE),
    ('PACK',   'Pack',        NULL,  FALSE),
    ('BOTTLE', 'Bottle',      NULL,  FALSE),
    ('VIAL',   'Vial',        NULL,  FALSE),
    ('AMP',    'Ampoule',     'amp',  FALSE),
    ('SACHET', 'Sachet',      NULL,  FALSE),
    ('TUBE',   'Tube',        NULL,  FALSE),
    ('KG',     'Kilogram',    'kg',   TRUE),
    ('G',      'Gram',        'g',    TRUE),
    ('L',      'Litre',       'L',    TRUE),
    ('ML',     'Millilitre',  'ml',   TRUE),
    ('M',      'Metre',       'm',    TRUE),
    ('CM',     'Centimetre',  'cm',   TRUE),
    ('PAIR',   'Pair',        NULL,  FALSE),
    ('DOZEN',  'Dozen',       NULL,  FALSE),
    ('CARTON', 'Carton',      NULL,  FALSE),
    ('ROLL',   'Roll',        NULL,  FALSE),
    ('SET',    'Set',         NULL,  FALSE)
ON CONFLICT (code) DO NOTHING;

-- 2. Add product-catalogue permissions.
INSERT INTO permissions (code, module, description)
VALUES
    ('product.view',          'product', 'View products and product variants'),
    ('product.create',        'product', 'Create products and product variants'),
    ('product.update',        'product', 'Update products and product variants'),
    ('product.archive',       'product', 'Archive products and product variants'),
    ('product.restore',       'product', 'Restore archived products and product variants'),
    ('product.activate',      'product', 'Activate products and product variants'),
    ('product.deactivate',    'product', 'Deactivate products and product variants'),
    ('product.master.view',   'product', 'View product departments, categories and brands'),
    ('product.master.manage', 'product', 'Manage product departments, categories and brands'),
    ('product.unit.view',     'product', 'View units and product unit conversions'),
    ('product.unit.manage',   'product', 'Manage units and product unit conversions'),
    ('product.barcode.view',  'product', 'View product barcodes'),
    ('product.barcode.manage','product', 'Manage product barcodes'),
    ('product.attribute.view','product', 'View product attribute definitions and values'),
    ('product.attribute.manage','product', 'Manage product attribute definitions and values')
ON CONFLICT (code) DO NOTHING;

-- 3. Keep the Owner role's permission catalogue in sync.
-- The authorization service also grants Owners full control.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'OWNER'
  AND p.module = 'product'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 4. Default Manager access to product catalogue operations.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
CROSS JOIN permissions p
WHERE r.code = 'MANAGER'
  AND p.module = 'product'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 5. Pharmacists can work with products and view supporting masters.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
  ON p.code IN (
      'product.view',
      'product.create',
      'product.update',
      'product.master.view',
      'product.unit.view',
      'product.barcode.view',
      'product.attribute.view'
  )
WHERE r.code = 'PHARMACIST'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 6. Staff can view the product catalogue and supporting unit list.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p
  ON p.code IN (
      'product.view',
      'product.master.view',
      'product.unit.view',
      'product.barcode.view',
      'product.attribute.view'
  )
WHERE r.code = 'STAFF'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- 7. Configure existing tablet medicines with Tablet as their base unit.
-- This only adds the 1-tablet base unit. It does NOT assume how many
-- tablets are contained in a strip, blister, pack or box.
INSERT INTO product_variant_units (
    product_variant_id,
    unit_id,
    conversion_factor,
    is_purchase_unit,
    is_sale_unit
)
SELECT
    m.product_variant_id,
    u.id,
    1,
    TRUE,
    TRUE
FROM medicines m
JOIN dosage_forms df
  ON df.id = m.dosage_form_id
JOIN units u
  ON u.code = 'TAB'
JOIN product_variants pv
  ON pv.id = m.product_variant_id
WHERE LOWER(BTRIM(df.name)) IN ('tablet', 'tablets')
  AND NOT EXISTS (
      SELECT 1
      FROM product_variant_units pvu
      WHERE pvu.product_variant_id = m.product_variant_id
        AND pvu.unit_id = u.id
  );

-- 8. Set the base unit only after the corresponding unit mapping exists.
UPDATE product_variants pv
SET base_unit_id = u.id,
    updated_at = NOW()
FROM medicines m
JOIN dosage_forms df
  ON df.id = m.dosage_form_id
JOIN units u
  ON u.code = 'TAB'
JOIN product_variant_units pvu
  ON pvu.product_variant_id = m.product_variant_id
 AND pvu.unit_id = u.id
WHERE pv.id = m.product_variant_id
  AND LOWER(BTRIM(df.name)) IN ('tablet', 'tablets')
  AND pv.base_unit_id IS NULL;
