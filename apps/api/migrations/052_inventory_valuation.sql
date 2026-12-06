
-- ======================================================
-- 052: Inventory valuation foundation
-- ======================================================

ALTER TABLE purchase_items
    ADD COLUMN recoverable_tax_amount NUMERIC(20, 4),

    ADD COLUMN allocated_freight_amount NUMERIC(20, 4)
        NOT NULL DEFAULT 0,

    ADD COLUMN allocated_other_cost NUMERIC(20, 4)
        NOT NULL DEFAULT 0,

    ADD CONSTRAINT purchase_item_acquisition_components_check
        CHECK (
            (
                recoverable_tax_amount IS NULL
                OR recoverable_tax_amount BETWEEN 0 AND tax_amount
            )
            AND allocated_freight_amount >= 0
            AND allocated_other_cost >= 0
        );


-- ======================================================
-- 1. PURCHASE ACQUISITION COSTS
-- ======================================================

CREATE VIEW purchase_item_acquisition_costs AS

SELECT
    id AS purchase_item_id,
    purchase_id,
    product_variant_id,
    base_quantity,

    CASE
        WHEN recoverable_tax_amount IS NOT NULL
             OR tax_amount = 0
        THEN
            line_total
            - COALESCE(recoverable_tax_amount, 0)
            + allocated_freight_amount
            + allocated_other_cost
    END AS acquisition_cost,

    CASE
        WHEN recoverable_tax_amount IS NOT NULL
             OR tax_amount = 0
        THEN ROUND(
            (
                line_total
                - COALESCE(recoverable_tax_amount, 0)
                + allocated_freight_amount
                + allocated_other_cost
            ) / NULLIF(base_quantity, 0),
            12
        )
    END AS acquisition_cost_per_base_unit

FROM purchase_items;


-- ======================================================
-- 2. STOCK MOVEMENT COST RECORDS
-- ======================================================

CREATE TABLE inventory_movement_costs (

    stock_movement_id UUID PRIMARY KEY
        REFERENCES stock_movements(id)
        ON DELETE RESTRICT,

    purchase_item_id UUID
        REFERENCES purchase_items(id)
        ON DELETE RESTRICT,

    cost_delta NUMERIC(38, 12) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);


-- ======================================================
-- 3. INDIVIDUAL SERIAL COSTS
-- ======================================================

CREATE TABLE inventory_serial_costs (

    inventory_serial_id UUID PRIMARY KEY
        REFERENCES inventory_serials(id)
        ON DELETE RESTRICT,

    purchase_item_id UUID
        REFERENCES purchase_items(id)
        ON DELETE RESTRICT,

    acquisition_cost NUMERIC(38, 12) NOT NULL
        CHECK (acquisition_cost >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()

);
