-- =========================================================
-- 035: Fix sale item serial validation column references
-- Migration 017 uses current_location_id and serial_status.
-- =========================================================

CREATE OR REPLACE FUNCTION validate_sale_item_serial()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
    sale_status TEXT;
    sale_location_id UUID;
    serial_location_id UUID;
    serial_status_value TEXT;
    sale_item_quantity NUMERIC(20, 8);
BEGIN
    SELECT tracking_policy
    INTO current_policy
    FROM product_variants
    WHERE id = NEW.product_variant_id;

    IF current_policy IS DISTINCT FROM 'SERIAL' THEN
        RAISE EXCEPTION
            'Serial numbers can only be assigned to serial-tracked products';
    END IF;

    SELECT s.status, s.location_id, si.quantity
    INTO sale_status, sale_location_id, sale_item_quantity
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE si.id = NEW.sale_item_id
      AND si.product_variant_id = NEW.product_variant_id;

    IF sale_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Serial numbers can only be assigned while the sale is a draft';
    END IF;

    IF sale_item_quantity IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION
            'Each serial assignment must belong to a sale item with quantity one';
    END IF;

    SELECT current_location_id, serial_status
    INTO serial_location_id, serial_status_value
    FROM inventory_serials
    WHERE id = NEW.inventory_serial_id
      AND product_variant_id = NEW.product_variant_id;

    IF serial_status_value IS DISTINCT FROM 'AVAILABLE' THEN
        RAISE EXCEPTION
            'Only available serial numbers can be sold';
    END IF;

    IF serial_location_id IS DISTINCT FROM sale_location_id THEN
        RAISE EXCEPTION
            'The serial number is not available at this sale location';
    END IF;

    RETURN NEW;
END;
$$;