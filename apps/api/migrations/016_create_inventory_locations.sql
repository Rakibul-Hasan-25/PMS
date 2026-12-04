
-- =========================================================
-- 016: Inventory locations
-- Shelves, counters, refrigerators, freezers and store rooms.
-- =========================================================

CREATE TABLE inventory_locations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    parent_id UUID
        REFERENCES inventory_locations(id) ON DELETE RESTRICT,

    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,

    location_type TEXT NOT NULL DEFAULT 'SHELF'
        CHECK (
            location_type IN (
                'STORE_ROOM',
                'SHELF',
                'COUNTER',
                'REFRIGERATOR',
                'FREEZER',
                'DISPLAY',
                'OTHER'
            )
        ),

    description TEXT,

    minimum_temperature NUMERIC(6, 2),
    maximum_temperature NUMERIC(6, 2),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,

    CONSTRAINT inventory_locations_temperature_check
        CHECK (
            minimum_temperature IS NULL
            OR maximum_temperature IS NULL
            OR minimum_temperature <= maximum_temperature
        )
);

CREATE INDEX inventory_locations_parent_idx
ON inventory_locations (parent_id);

CREATE INDEX inventory_locations_type_idx
ON inventory_locations (location_type);

CREATE UNIQUE INDEX inventory_locations_name_unique
ON inventory_locations (parent_id, LOWER(name))
WHERE deleted_at IS NULL
  AND parent_id IS NOT NULL;

CREATE UNIQUE INDEX inventory_locations_root_name_unique
ON inventory_locations (LOWER(name))
WHERE deleted_at IS NULL
  AND parent_id IS NULL;
