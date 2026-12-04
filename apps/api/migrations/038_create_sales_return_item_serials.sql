-- =========================================================
-- 038: Sales return serial numbers and posting validation
-- =========================================================

-- Ensure a serial can be identified on its original sale line.
ALTER TABLE sale_item_serials
ADD CONSTRAINT sale_item_serials_sale_serial_unique
UNIQUE (sale_item_id, inventory_serial_id);


CREATE TABLE sales_return_item_serials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    sale_return_item_id UUID NOT NULL,

    sale_item_id UUID NOT NULL,

    product_variant_id UUID NOT NULL,

    inventory_serial_id UUID NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT sales_return_item_serials_return_item_fk
        FOREIGN KEY (
            sale_return_item_id,
            sale_item_id,
            product_variant_id
        )
        REFERENCES sales_return_items (
            id,
            sale_item_id,
            product_variant_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT sales_return_item_serials_original_serial_fk
        FOREIGN KEY (sale_item_id, inventory_serial_id)
        REFERENCES sale_item_serials (
            sale_item_id,
            inventory_serial_id
        )
        ON DELETE RESTRICT,

    CONSTRAINT sales_return_item_serials_serial_unique
        UNIQUE (inventory_serial_id),

    CONSTRAINT sales_return_item_serials_item_unique
        UNIQUE (sale_return_item_id)
);

CREATE INDEX sales_return_item_serials_sale_item_idx
ON sales_return_item_serials (sale_item_id);

CREATE INDEX sales_return_item_serials_variant_idx
ON sales_return_item_serials (product_variant_id);


-- A returned serial must be one that was sold on the original line.
CREATE OR REPLACE FUNCTION validate_sales_return_item_serial()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    return_status TEXT;
    return_location_id UUID;
    item_policy TEXT;
    item_disposition TEXT;
    item_quantity NUMERIC(20, 8);

    serial_location_id UUID;
    serial_status_value TEXT;
BEGIN
    SELECT
        sr.status,
        s.location_id,
        pv.tracking_policy,
        sri.disposition,
        sri.quantity
    INTO
        return_status,
        return_location_id,
        item_policy,
        item_disposition,
        item_quantity
    FROM sales_return_items sri
    JOIN sales_returns sr
      ON sr.id = sri.sales_return_id
    JOIN sales s
      ON s.id = sr.sale_id
    JOIN product_variants pv
      ON pv.id = sri.product_variant_id
    WHERE sri.id = NEW.sale_return_item_id
      AND sri.sale_item_id = NEW.sale_item_id
      AND sri.product_variant_id = NEW.product_variant_id;

    IF return_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Serial assignments can only be changed while the return is a draft';
    END IF;

    IF item_policy IS DISTINCT FROM 'SERIAL' THEN
        RAISE EXCEPTION
            'Returned serials can only be assigned to serial-tracked products';
    END IF;

    IF item_quantity IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION
            'A serial return line must have quantity one';
    END IF;

    SELECT current_location_id, serial_status
    INTO serial_location_id, serial_status_value
    FROM inventory_serials
    WHERE id = NEW.inventory_serial_id
      AND product_variant_id = NEW.product_variant_id;

    IF serial_status_value IS DISTINCT FROM 'SOLD' THEN
        RAISE EXCEPTION
            'Only a sold serial number can be returned';
    END IF;

    IF serial_location_id IS DISTINCT FROM return_location_id THEN
        RAISE EXCEPTION
            'The serial number is not at the original sale location';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_return_item_serials_validate_trigger
BEFORE INSERT OR UPDATE
ON sales_return_item_serials
FOR EACH ROW
EXECUTE FUNCTION validate_sales_return_item_serial();


-- Serial assignments can only be deleted while the return is a draft.
CREATE OR REPLACE FUNCTION guard_sales_return_item_serial_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    return_status TEXT;
BEGIN
    SELECT sr.status
    INTO return_status
    FROM sales_return_items sri
    JOIN sales_returns sr
      ON sr.id = sri.sales_return_id
    WHERE sri.id = OLD.sale_return_item_id;

    IF return_status IS DISTINCT FROM 'DRAFT' THEN
        RAISE EXCEPTION
            'Serial assignments cannot be deleted after the return leaves draft status';
    END IF;

    RETURN OLD;
END;
$$;

CREATE TRIGGER sales_return_item_serials_delete_guard
BEFORE DELETE
ON sales_return_item_serials
FOR EACH ROW
EXECUTE FUNCTION guard_sales_return_item_serial_delete();


-- Validate the complete return before it can be posted.
CREATE OR REPLACE FUNCTION validate_sales_return_posting()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    computed_total NUMERIC(20, 4);
    item_count BIGINT;

    item_record RECORD;
    serial_count BIGINT;

    original_item_id UUID;
    sold_quantity NUMERIC(20, 8);
    previously_returned NUMERIC(20, 8);
    this_return_quantity NUMERIC(20, 8);
BEGIN
    IF OLD.status = 'DRAFT'
       AND NEW.status = 'POSTED' THEN

        SELECT COUNT(*), COALESCE(SUM(line_total), 0)
        INTO item_count, computed_total
        FROM sales_return_items
        WHERE sales_return_id = NEW.id;

        IF item_count = 0 THEN
            RAISE EXCEPTION
                'A return must contain at least one item before posting';
        END IF;

        IF NEW.total_amount IS DISTINCT FROM computed_total THEN
            RAISE EXCEPTION
                'Return total does not match the sum of its return items';
        END IF;

        -- Every serial-tracked line needs exactly one serial.
        FOR item_record IN
            SELECT
                sri.id,
                pv.tracking_policy
            FROM sales_return_items sri
            JOIN product_variants pv
              ON pv.id = sri.product_variant_id
            WHERE sri.sales_return_id = NEW.id
        LOOP
            SELECT COUNT(*)
            INTO serial_count
            FROM sales_return_item_serials
            WHERE sale_return_item_id = item_record.id;

            IF item_record.tracking_policy = 'SERIAL'
               AND serial_count <> 1 THEN
                RAISE EXCEPTION
                    'Each serial-tracked return item must have exactly one serial assignment';
            END IF;

            IF item_record.tracking_policy <> 'SERIAL'
               AND serial_count <> 0 THEN
                RAISE EXCEPTION
                    'Non-serial products cannot have returned serial assignments';
            END IF;
        END LOOP;

        -- Lock original sale lines in a consistent order.
        -- This prevents concurrent returns from exceeding sold quantity.
        FOR original_item_id IN
            SELECT sale_item_id
            FROM sales_return_items
            WHERE sales_return_id = NEW.id
            GROUP BY sale_item_id
            ORDER BY sale_item_id
        LOOP
            SELECT base_quantity
            INTO sold_quantity
            FROM sale_items
            WHERE id = original_item_id
            FOR UPDATE;

            SELECT COALESCE(SUM(sri.base_quantity), 0)
            INTO previously_returned
            FROM sales_return_items sri
            JOIN sales_returns sr
              ON sr.id = sri.sales_return_id
            WHERE sri.sale_item_id = original_item_id
              AND sr.status = 'POSTED';

            SELECT COALESCE(SUM(base_quantity), 0)
            INTO this_return_quantity
            FROM sales_return_items
            WHERE sale_item_id = original_item_id
              AND sales_return_id = NEW.id;

            IF previously_returned + this_return_quantity > sold_quantity THEN
                RAISE EXCEPTION
                    'Posting this return would exceed the quantity originally sold';
            END IF;
        END LOOP;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER sales_returns_post_validation_trigger
BEFORE UPDATE OF status
ON sales_returns
FOR EACH ROW
EXECUTE FUNCTION validate_sales_return_posting();