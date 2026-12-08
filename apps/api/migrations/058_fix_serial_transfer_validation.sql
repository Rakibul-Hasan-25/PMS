-- Qualify the serial columns so PostgreSQL can distinguish them from local
-- variables when a serial-tracked item is added to a transfer.
CREATE OR REPLACE FUNCTION validate_stock_transfer_item()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
    transfer_status TEXT;
    source_id UUID;
    serial_location_id UUID;
    selected_serial_status TEXT;
BEGIN
    SELECT v.tracking_policy INTO current_policy
    FROM product_variants v WHERE v.id = NEW.product_variant_id;

    IF current_policy IS NULL THEN
        RAISE EXCEPTION 'Product variant % does not exist', NEW.product_variant_id;
    END IF;

    SELECT t.status, t.source_location_id INTO transfer_status, source_id
    FROM stock_transfers t WHERE t.id = NEW.transfer_id;

    IF transfer_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION 'Transfer items can only be changed while the transfer is a draft';
    END IF;

    IF current_policy IN ('BATCH', 'BATCH_EXPIRY') THEN
        IF NEW.batch_id IS NULL THEN
            RAISE EXCEPTION 'A batch is required for this product variant';
        END IF;
    ELSIF NEW.batch_id IS NOT NULL THEN
        RAISE EXCEPTION 'This product variant cannot use inventory batches';
    END IF;

    IF current_policy = 'SERIAL' THEN
        IF NEW.inventory_serial_id IS NULL THEN
            RAISE EXCEPTION 'A serial number is required for serial-tracked products';
        END IF;
        IF NEW.quantity <> 1 OR NEW.conversion_factor <> 1 THEN
            RAISE EXCEPTION 'Each serial-tracked transfer item must represent exactly one base unit';
        END IF;

        SELECT s.current_location_id, s.serial_status
        INTO serial_location_id, selected_serial_status
        FROM inventory_serials s
        WHERE s.id = NEW.inventory_serial_id
          AND s.product_variant_id = NEW.product_variant_id;

        IF selected_serial_status IS DISTINCT FROM 'AVAILABLE' THEN
            RAISE EXCEPTION 'Only available serial numbers can be transferred';
        END IF;
        IF serial_location_id IS DISTINCT FROM source_id THEN
            RAISE EXCEPTION 'The serial number is not currently at the transfer source location';
        END IF;
    ELSIF NEW.inventory_serial_id IS NOT NULL THEN
        RAISE EXCEPTION 'Serial numbers cannot be attached to non-serial-tracked products';
    END IF;

    RETURN NEW;
END;
$$;
