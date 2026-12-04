
BEGIN;

-- Add independent medicine information columns.
ALTER TABLE medicines
    ADD COLUMN product_name TEXT NOT NULL,
    ADD COLUMN generic_name TEXT,
    ADD COLUMN strength TEXT NOT NULL,
    ADD COLUMN dosage_form TEXT NOT NULL,
    ADD COLUMN manufacturer TEXT,
    ADD COLUMN category TEXT;

-- Remove relationships with the five master tables.
ALTER TABLE medicines
    DROP CONSTRAINT fk_medicines_generic_name,
    DROP CONSTRAINT fk_medicines_strength,
    DROP CONSTRAINT fk_medicines_dosage_form,
    DROP CONSTRAINT fk_medicines_manufacturer,
    DROP CONSTRAINT fk_medicines_category;

-- Remove the old foreign-key columns.
ALTER TABLE medicines
    DROP COLUMN generic_name_id,
    DROP COLUMN strength_id,
    DROP COLUMN dosage_form_id,
    DROP COLUMN manufacturer_id,
    DROP COLUMN category_id;

COMMIT;
