
-- =====================================================
-- MIGRATION 007
-- Pharmacy registration and Owner profile
-- =====================================================

-- -----------------------------------------------------
-- 1. OWNER PROFILE
-- -----------------------------------------------------

CREATE TABLE pharmacy_owner_profiles (
    user_id TEXT PRIMARY KEY
        REFERENCES "user"(id)
        ON DELETE RESTRICT,

    mobile_number VARCHAR(20) NOT NULL,

    residential_address TEXT,

    -- Store application-encrypted values only.
    national_id_encrypted BYTEA,

    tin_encrypted BYTEA,

    business_training_completed BOOLEAN
        NOT NULL DEFAULT FALSE,

    business_training_certificate_number TEXT,

    business_training_completed_at DATE,

    created_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW()
);


-- -----------------------------------------------------
-- 2. PHARMACY PROFILE
-- -----------------------------------------------------

CREATE TABLE pharmacies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- One pharmacy per local database.
    singleton_key BOOLEAN
        NOT NULL DEFAULT TRUE
        UNIQUE
        CHECK (singleton_key = TRUE),

    owner_user_id TEXT NOT NULL UNIQUE
        REFERENCES "user"(id)
        ON DELETE RESTRICT,

    -- Pharmacy identity
    pharmacy_name VARCHAR(200) NOT NULL,

    legal_business_name VARCHAR(250),

    business_entity_type TEXT
        NOT NULL DEFAULT 'SOLE_PROPRIETORSHIP'
        CHECK (
            business_entity_type IN (
                'SOLE_PROPRIETORSHIP',
                'PARTNERSHIP',
                'PRIVATE_LIMITED_COMPANY',
                'PUBLIC_LIMITED_COMPANY',
                'OTHER'
            )
        ),

    outlet_type TEXT
        NOT NULL DEFAULT 'RETAIL_PHARMACY'
        CHECK (
            outlet_type IN (
                'RETAIL_PHARMACY',
                'MODEL_PHARMACY',
                'MODEL_MEDICINE_SHOP',
                'OTHER'
            )
        ),

    -- Contact information
    business_phone VARCHAR(20) NOT NULL,

    alternate_phone VARCHAR(20),

    business_email VARCHAR(255),

    website VARCHAR(500),

    -- Pharmacy address
    address_line_1 TEXT NOT NULL,

    address_line_2 TEXT,

    locality VARCHAR(150),

    post_office VARCHAR(150),

    postal_code VARCHAR(20),

    upazila VARCHAR(150) NOT NULL,

    district VARCHAR(150) NOT NULL,

    division VARCHAR(150) NOT NULL,

    country VARCHAR(100)
        NOT NULL DEFAULT 'Bangladesh',

    -- Trade licence
    trade_license_number VARCHAR(100),

    trade_license_issuing_authority VARCHAR(200),

    trade_license_issue_date DATE,

    trade_license_expiry_date DATE,

    -- DGDA drug licence
    drug_license_number VARCHAR(100),

    drug_license_issue_date DATE,

    drug_license_expiry_date DATE,

    drug_license_issuing_office VARCHAR(200),

    -- Model Pharmacy / Model Medicine Shop accreditation
    accreditation_status TEXT
        NOT NULL DEFAULT 'NOT_APPLIED'
        CHECK (
            accreditation_status IN (
                'NOT_APPLIED',
                'APPLIED',
                'ACCREDITED',
                'EXPIRED',
                'NOT_APPLICABLE'
            )
        ),

    accreditation_certificate_number VARCHAR(100),

    accreditation_valid_until DATE,

    -- Premises
    premises_ownership_type TEXT
        CHECK (
            premises_ownership_type IN (
                'OWNED',
                'RENTED',
                'LEASED',
                'OTHER'
            )
        ),

    premises_lease_expiry_date DATE,

    premises_area_sqft NUMERIC(10, 2)
        CHECK (
            premises_area_sqft IS NULL
            OR premises_area_sqft > 0
        ),

    -- Operational facilities
    has_air_conditioning BOOLEAN,

    has_pharmacy_grade_refrigerator BOOLEAN,

    has_temperature_monitoring BOOLEAN,

    has_medicine_shelving BOOLEAN,

    has_counselling_area BOOLEAN,

    -- Local pharmacy registration state
    registration_status TEXT
        NOT NULL DEFAULT 'SETUP_INCOMPLETE'
        CHECK (
            registration_status IN (
                'SETUP_INCOMPLETE',
                'ACTIVE',
                'SUSPENDED',
                'CLOSED'
            )
        ),

    created_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ
        NOT NULL DEFAULT NOW()
);


-- -----------------------------------------------------
-- 3. INDEXES
-- -----------------------------------------------------

CREATE INDEX idx_pharmacies_owner_user
    ON pharmacies(owner_user_id);

CREATE INDEX idx_pharmacies_drug_license
    ON pharmacies(drug_license_number);

CREATE INDEX idx_pharmacies_trade_license
    ON pharmacies(trade_license_number);


-- -----------------------------------------------------
-- MIGRATION COMPLETE
-- -----------------------------------------------------
