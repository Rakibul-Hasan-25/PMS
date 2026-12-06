-- Serialize ledger postings against changes to location availability.
CREATE OR REPLACE FUNCTION validate_stock_movement_location()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  PERFORM id FROM inventory_locations
    WHERE id = NEW.location_id AND is_active AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inventory location is inactive or unavailable' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stock_movements_location_guard
BEFORE INSERT ON stock_movements FOR EACH ROW
EXECUTE FUNCTION validate_stock_movement_location();
