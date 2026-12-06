ALTER TABLE stock_movements ALTER COLUMN created_by TYPE TEXT USING created_by::text;

-- Negative candidate rows violate CHECK constraints before ON CONFLICT runs.
CREATE OR REPLACE FUNCTION apply_stock_movement_to_balance()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    UPDATE inventory_balances SET on_hand_quantity = on_hand_quantity + NEW.quantity_delta, updated_at = NOW()
    WHERE product_variant_id = NEW.product_variant_id AND location_id = NEW.location_id
      AND batch_id IS NOT DISTINCT FROM NEW.batch_id
      AND on_hand_quantity + NEW.quantity_delta >= reserved_quantity;
    IF FOUND THEN RETURN NEW; END IF;
    IF NEW.quantity_delta < 0 THEN
        RAISE EXCEPTION 'Insufficient available stock' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.batch_id IS NULL THEN
        INSERT INTO inventory_balances (product_variant_id, location_id, batch_id, on_hand_quantity)
        VALUES (NEW.product_variant_id, NEW.location_id, NULL, NEW.quantity_delta)
        ON CONFLICT (product_variant_id, location_id) WHERE batch_id IS NULL
        DO UPDATE SET on_hand_quantity = inventory_balances.on_hand_quantity + EXCLUDED.on_hand_quantity, updated_at = NOW();
    ELSE
        INSERT INTO inventory_balances (product_variant_id, location_id, batch_id, on_hand_quantity)
        VALUES (NEW.product_variant_id, NEW.location_id, NEW.batch_id, NEW.quantity_delta)
        ON CONFLICT (product_variant_id, location_id, batch_id) WHERE batch_id IS NOT NULL
        DO UPDATE SET on_hand_quantity = inventory_balances.on_hand_quantity + EXCLUDED.on_hand_quantity, updated_at = NOW();
    END IF;
    RETURN NEW;
END;
$$;
