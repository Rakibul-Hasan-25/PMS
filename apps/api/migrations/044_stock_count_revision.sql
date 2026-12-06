-- Detect changes even when movements cancel out to the original quantity.
ALTER TABLE inventory_balances ADD COLUMN movement_revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE stock_count_items ADD COLUMN snapshot_revision BIGINT NOT NULL DEFAULT -1;
ALTER TABLE stock_count_items ADD COLUMN count_confirmed BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION apply_stock_movement_to_balance()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  UPDATE inventory_balances SET on_hand_quantity=on_hand_quantity+NEW.quantity_delta,
    movement_revision=movement_revision+1, updated_at=NOW()
  WHERE product_variant_id=NEW.product_variant_id AND location_id=NEW.location_id
    AND batch_id IS NOT DISTINCT FROM NEW.batch_id
    AND on_hand_quantity+NEW.quantity_delta >= reserved_quantity;
  IF FOUND THEN RETURN NEW; END IF;
  IF NEW.quantity_delta < 0 THEN
    RAISE EXCEPTION 'Insufficient available stock' USING ERRCODE='P0001';
  END IF;
  IF NEW.batch_id IS NULL THEN
    INSERT INTO inventory_balances(product_variant_id,location_id,batch_id,on_hand_quantity,movement_revision)
    VALUES(NEW.product_variant_id,NEW.location_id,NULL,NEW.quantity_delta,1)
    ON CONFLICT(product_variant_id,location_id) WHERE batch_id IS NULL
    DO UPDATE SET on_hand_quantity=inventory_balances.on_hand_quantity+EXCLUDED.on_hand_quantity,
      movement_revision=inventory_balances.movement_revision+1,updated_at=NOW();
  ELSE
    INSERT INTO inventory_balances(product_variant_id,location_id,batch_id,on_hand_quantity,movement_revision)
    VALUES(NEW.product_variant_id,NEW.location_id,NEW.batch_id,NEW.quantity_delta,1)
    ON CONFLICT(product_variant_id,location_id,batch_id) WHERE batch_id IS NOT NULL
    DO UPDATE SET on_hand_quantity=inventory_balances.on_hand_quantity+EXCLUDED.on_hand_quantity,
      movement_revision=inventory_balances.movement_revision+1,updated_at=NOW();
  END IF;
  RETURN NEW;
END;
$$;

-- An approved snapshot may become stale before posting; allow a recount.
CREATE OR REPLACE FUNCTION validate_stock_count_status()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status=OLD.status
    OR (OLD.status='DRAFT' AND NEW.status IN ('IN_PROGRESS','CANCELLED'))
    OR (OLD.status='IN_PROGRESS' AND NEW.status IN ('SUBMITTED','CANCELLED'))
    OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','REJECTED'))
    OR (OLD.status='REJECTED' AND NEW.status IN ('IN_PROGRESS','CANCELLED'))
    OR (OLD.status='APPROVED' AND NEW.status IN ('POSTED','IN_PROGRESS'))
  THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Invalid stock count status transition: % -> %', OLD.status, NEW.status;
END;
$$;
