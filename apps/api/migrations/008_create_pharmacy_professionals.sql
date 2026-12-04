
-- =====================================================
-- MIGRATION 008
-- Pharmacy professional records
-- =====================================================

CREATE TABLE pharmacy_professionals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    pharmacy_id UUID NOT NULL
        REFERENCES pharmacies(id)
        ON DELETE RESTRICT,

    full_name VARCHAR(200) NOT NULL,

    professional_role TEXT NOT NULL
        DEFAULT 'PHARMACIST'
        CHECK (
            professional_role IN (
                'PHARMACIST',
                'PHARMACY_ASSISTANT',
                'OTHER'
            )
        ),

    pcb_registration_number VARCHAR(100) NOT NULL,

    pcb_registration_grade VARCHAR(20) NOT NULL
        CHECK (
            pcb_registration_grade IN ('A', 'B', 'C')
        ),

    registration_valid_from DATE,

    registration_valid_until DATE,

    mobile_number VARCHAR(20),

    email VARCHAR(255),

    is_pharmacist_in_charge BOOLEAN
        NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_pharmacy_pcb_registration
        UNIQUE (pharmacy_id, pcb_registration_number)
);

-- At most one pharmacist-in-charge per pharmacy.
CREATE UNIQUE INDEX uq_pharmacy_primary_pharmacist
    ON pharmacy_professionals(pharmacy_id)
    WHERE is_pharmacist_in_charge = TRUE;

CREATE INDEX idx_pharmacy_professionals_pharmacy
    ON pharmacy_professionals(pharmacy_id);

-- =====================================================
-- MIGRATION TRACKER
-- =====================================================

INSERT INTO schema_migrations (migration_name)
VALUES ('008_create_pharmacy_professionals.sql')
ON CONFLICT (migration_name) DO NOTHING;
