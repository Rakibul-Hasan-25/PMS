-- Preserve an existing POS choice. Otherwise use an active location named Outlet,
-- or create an outlet location without moving any existing stock.
DO $$
DECLARE outlet_id UUID;
BEGIN
  IF EXISTS (SELECT 1 FROM pos_settings WHERE singleton AND selling_location_id IS NULL) THEN
    SELECT id INTO outlet_id FROM inventory_locations
      WHERE is_active AND deleted_at IS NULL AND lower(btrim(name)) = 'outlet'
      ORDER BY created_at, id LIMIT 1;
    IF outlet_id IS NULL THEN
      INSERT INTO inventory_locations(code,name,location_type)
      VALUES ('POS-OUTLET-' || gen_random_uuid()::text, 'Outlet', 'OTHER')
      RETURNING id INTO outlet_id;
    END IF;
    UPDATE pos_settings SET selling_location_id=outlet_id, updated_at=NOW()
      WHERE singleton AND selling_location_id IS NULL;
  END IF;
END $$;
