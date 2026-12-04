
-- =========================================================
-- 033: Sale item serial numbers
-- =========================================================

-- Every sale must identify the inventory location from which
-- its products are sold. This migration runs before POS data
-- is introduced, so the column can be NOT NULL.
ALTER TABLE sales
ADD COLUMN location_id UUID NOT NULL
    REFERENCES inventory_locations(id) ON DELETE RESTRICT;

CREATE INDEX sales_location_date_idx
ON sales (location_id, sale_date DESC);


CREATE TABLE sale_item_serials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    sale_item_id UUID NOT NULL,

    product_variant_id UUID NOT NULL,

    inventory_serial_id UUID NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sale_item_serials_item_fk
        FOREIGN KEY (sale_item_id, product_variant_id)
        REFERENCES sale_items (id, product_variant_id)
        ON DELETE RESTRICT,

    CONSTRAINT sale_item_serials_inventory_serial_fk
        FOREIGN KEY (inventory_serial_id, product_variant_id)
        REFERENCES inventory_serials (id, product_variant_id)
        ON DELETE RESTRICT,

    CONSTRAINT sale_item_serials_inventory_serial_unique
        UNIQUE (inventory_serial_id)
);

CREATE INDEX sale_item_serials_sale_item_idx
ON sale_item_serials (sale_item_id);

CREATE INDEX sale_item_serials_variant_idx
ON sale_item_serials (product_variant_id);


-- Validate serial assignment.
CREATE OR REPLACE FUNCTION validate_sale_item_serial()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    current_policy TEXT;
    sale_status TEXT;
    sale_location_id UUID;
    serial_location_id UUID;
    serial_status TEXT;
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

    IF sale_item_quantity <> 1 THEN
        RAISE EXCEPTION
            'Each serial assignment must belong to a sale item with quantity one';
    END IF;

    SELECT location_id, status
    INTO serial_location_id, serial_status
    FROM inventory_serials
    WHERE id = NEW.inventory_serial_id
      AND product_variant_id = NEW.product_variant_id;

    IF serial_status IS DISTINCT FROM 'AVAILABLE' THEN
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

CREATE TRIGGER sale_item_serials_validate_trigger
BEFORE INSERT OR UPDATE
ON sale_item_serials
FOR EACH ROW
EXECUTE FUNCTION validate_sale_item_serial();


-- Serial assignments cannot be removed after the sale leaves draft.
CREATE OR REPLACE FUNCTION guard_sale_item_serial_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    sale_status TEXT;
BEGIN
    SELECT s.status
    INTO sale_status
    FROM sale_items si
    JOIN sales s ON s.id = si.sale_id
    WHERE si.id = OLD.sale_item_id;

    IF sale_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Serial assignments cannot be deleted after the sale leaves draft status';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER sale_item_serials_delete_guard
BEFORE DELETE
ON sale_item_serials
FOR EACH ROW
EXECUTE FUNCTION guard_sale_item_serial_delete();
