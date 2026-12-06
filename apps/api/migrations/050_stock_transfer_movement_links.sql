-- Associate each new transfer movement with its exact item (and serial, if any).
-- Existing historical movements remain unchanged because their line linkage
-- cannot be reconstructed reliably when multiple lines share the same variant.
ALTER TABLE stock_movements ADD COLUMN stock_transfer_item_id UUID
  REFERENCES stock_transfer_items(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX stock_movements_transfer_item_direction_unique
  ON stock_movements(stock_transfer_item_id, movement_type)
  WHERE stock_transfer_item_id IS NOT NULL;

CREATE OR REPLACE FUNCTION validate_stock_transfer_movement_link()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  item stock_transfer_items%ROWTYPE;
  transfer stock_transfers%ROWTYPE;
BEGIN
  IF NEW.stock_transfer_item_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO item FROM stock_transfer_items WHERE id=NEW.stock_transfer_item_id;
  SELECT * INTO transfer FROM stock_transfers WHERE id=item.transfer_id;
  IF NOT FOUND OR NEW.reference_type IS DISTINCT FROM 'STOCK_TRANSFER'
    OR NEW.reference_id IS DISTINCT FROM item.transfer_id
    OR NEW.product_variant_id IS DISTINCT FROM item.product_variant_id
    OR NEW.batch_id IS DISTINCT FROM item.batch_id
    OR (NEW.movement_type = 'TRANSFER_OUT' AND
        (NEW.location_id IS DISTINCT FROM transfer.source_location_id OR NEW.quantity_delta IS DISTINCT FROM -item.base_quantity))
    OR (NEW.movement_type = 'TRANSFER_IN' AND
        (NEW.location_id NOT IN (transfer.source_location_id, transfer.destination_location_id) OR NEW.quantity_delta IS DISTINCT FROM item.base_quantity))
    OR NEW.movement_type NOT IN ('TRANSFER_IN','TRANSFER_OUT') THEN
    RAISE EXCEPTION 'Transfer movement does not match its item' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER stock_transfer_movement_link_guard BEFORE INSERT ON stock_movements
FOR EACH ROW EXECUTE FUNCTION validate_stock_transfer_movement_link();
