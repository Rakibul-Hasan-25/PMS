
-- =========================================================
-- 053: Inventory cost balances
-- =========================================================

-- Indexes for inventory valuation queries.

CREATE INDEX inventory_valuation_movement_lookup_idx
ON stock_movements (
    product_variant_id,
    location_id,
    batch_id
);

CREATE INDEX inventory_movement_cost_purchase_item_idx
ON inventory_movement_costs (purchase_item_id);


-- =========================================================
-- 1. VALIDATE MOVEMENT COST DIRECTION
-- =========================================================

CREATE OR REPLACE FUNCTION validate_inventory_movement_cost()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    movement_quantity NUMERIC;
BEGIN
    SELECT quantity_delta
    INTO movement_quantity
    FROM stock_movements
    WHERE id = NEW.stock_movement_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Stock movement not found';
    END IF;

    IF movement_quantity > 0
       AND NEW.cost_delta < 0 THEN

        RAISE EXCEPTION
            'Incoming stock cannot have a negative acquisition value';

    END IF;

    IF movement_quantity < 0
       AND NEW.cost_delta > 0 THEN

        RAISE EXCEPTION
            'Outgoing stock cannot have a positive acquisition value';

    END IF;

    RETURN NEW;
END;
$$;


CREATE TRIGGER inventory_movement_cost_validation_trigger
BEFORE INSERT OR UPDATE
ON inventory_movement_costs
FOR EACH ROW
EXECUTE FUNCTION validate_inventory_movement_cost();


-- =========================================================
-- 2. PROTECT POSTED MOVEMENT COSTS
-- =========================================================

CREATE OR REPLACE FUNCTION prevent_inventory_cost_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION
        'Posted inventory costs are immutable';
END;
$$;


CREATE TRIGGER inventory_movement_cost_immutable_trigger
BEFORE UPDATE OR DELETE
ON inventory_movement_costs
FOR EACH ROW
EXECUTE FUNCTION prevent_inventory_cost_mutation();


CREATE TRIGGER inventory_movement_cost_truncate_trigger
BEFORE TRUNCATE
ON inventory_movement_costs
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_inventory_cost_mutation();


CREATE TRIGGER inventory_serial_cost_immutable_trigger
BEFORE UPDATE OR DELETE
ON inventory_serial_costs
FOR EACH ROW
EXECUTE FUNCTION prevent_inventory_cost_mutation();


CREATE TRIGGER inventory_serial_cost_truncate_trigger
BEFORE TRUNCATE
ON inventory_serial_costs
FOR EACH STATEMENT
EXECUTE FUNCTION prevent_inventory_cost_mutation();


-- =========================================================
-- 3. INVENTORY COST BALANCE VIEW
-- =========================================================

CREATE VIEW inventory_cost_balances AS

WITH movement_totals AS (

    SELECT
        sm.product_variant_id,
        sm.location_id,
        sm.batch_id,

        COUNT(*) AS movement_count,

        COUNT(imc.stock_movement_id)
            AS costed_movement_count,

        SUM(sm.quantity_delta)
            AS ledger_quantity,

        SUM(imc.cost_delta)
            AS ledger_value

    FROM stock_movements sm

    LEFT JOIN inventory_movement_costs imc
        ON imc.stock_movement_id = sm.id

    GROUP BY
        sm.product_variant_id,
        sm.location_id,
        sm.batch_id

),

balance_status AS (

    SELECT
        ib.id AS inventory_balance_id,

        ib.product_variant_id,
        ib.location_id,
        ib.batch_id,

        pv.tracking_policy,

        ib.on_hand_quantity,
        ib.reserved_quantity,
        ib.available_quantity,

        COALESCE(mt.movement_count, 0)
            AS movement_count,

        COALESCE(mt.costed_movement_count, 0)
            AS costed_movement_count,

        COALESCE(mt.ledger_quantity, 0)
            AS ledger_quantity,

        mt.ledger_value,

        CASE

            WHEN COALESCE(mt.ledger_quantity, 0)
                 <> ib.on_hand_quantity
            THEN 'QUANTITY_MISMATCH'

            WHEN COALESCE(mt.movement_count, 0)
                 <> COALESCE(mt.costed_movement_count, 0)
            THEN 'UNKNOWN_COST'

            WHEN COALESCE(mt.ledger_value, 0) < 0
            THEN 'INVALID_COST'

            WHEN ib.on_hand_quantity = 0
                 AND COALESCE(mt.ledger_value, 0) <> 0
            THEN 'INVALID_COST'

            WHEN ib.on_hand_quantity = 0
            THEN 'EMPTY'

            ELSE 'VALUED'

        END AS valuation_status

    FROM inventory_balances ib

    JOIN product_variants pv
        ON pv.id = ib.product_variant_id

    LEFT JOIN movement_totals mt
        ON mt.product_variant_id = ib.product_variant_id

       AND mt.location_id = ib.location_id

       AND mt.batch_id
           IS NOT DISTINCT FROM ib.batch_id

)

SELECT
    inventory_balance_id,

    product_variant_id,
    location_id,
    batch_id,

    tracking_policy,

    on_hand_quantity,
    reserved_quantity,
    available_quantity,

    movement_count,
    costed_movement_count,

    movement_count - costed_movement_count
        AS uncosted_movement_count,

    ledger_quantity,

    valuation_status,

    CASE

        WHEN valuation_status = 'EMPTY'
        THEN 0::NUMERIC

        WHEN valuation_status = 'VALUED'
        THEN ledger_value

        ELSE NULL

    END AS inventory_value,

    CASE

        WHEN valuation_status = 'VALUED'

        THEN ROUND(
            ledger_value
            / NULLIF(on_hand_quantity, 0),
            12
        )

        ELSE NULL

    END AS average_unit_cost,

    valuation_status IN ('EMPTY', 'VALUED')
        AS valuation_available

FROM balance_status;


-- =========================================================
-- 4. SERIAL ACQUISITION COST LOOKUP
-- =========================================================

CREATE VIEW inventory_serial_valuation AS

SELECT
    s.id AS inventory_serial_id,

    s.product_variant_id,

    s.serial_number,

    s.current_location_id,

    s.serial_status,

    sc.purchase_item_id,

    sc.acquisition_cost,

    sc.acquisition_cost IS NOT NULL
        AS valuation_available

FROM inventory_serials s

LEFT JOIN inventory_serial_costs sc
    ON sc.inventory_serial_id = s.id;
