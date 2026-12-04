
-- =========================================================
-- 012: Unified product catalogue
-- Medicines and non-medicine products share this catalogue.
-- Transaction and migration tracking are managed by the runner.
-- =========================================================


-- 1. Departments
CREATE TABLE departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX departments_name_unique
ON departments (LOWER(name))
WHERE deleted_at IS NULL;


-- 2. Product categories
CREATE TABLE product_categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    department_id UUID NOT NULL
        REFERENCES departments(id) ON DELETE RESTRICT,

    parent_id UUID
        REFERENCES product_categories(id) ON DELETE RESTRICT,

    code TEXT,
    name TEXT NOT NULL,
    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX product_categories_department_idx
ON product_categories (department_id);

CREATE INDEX product_categories_parent_idx
ON product_categories (parent_id);

CREATE UNIQUE INDEX product_categories_root_name_unique
ON product_categories (department_id, LOWER(name))
WHERE parent_id IS NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX product_categories_child_name_unique
ON product_categories (department_id, parent_id, LOWER(name))
WHERE parent_id IS NOT NULL AND deleted_at IS NULL;


-- 3. Brands
CREATE TABLE brands (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    name TEXT NOT NULL,
    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX brands_name_unique
ON brands (LOWER(name))
WHERE deleted_at IS NULL;


-- 4. Products (parent product identity)
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    category_id UUID
        REFERENCES product_categories(id) ON DELETE RESTRICT,

    brand_id UUID
        REFERENCES brands(id) ON DELETE RESTRICT,

    name TEXT NOT NULL,
    description TEXT,

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX products_category_idx
ON products (category_id);

CREATE INDEX products_brand_idx
ON products (brand_id);

CREATE INDEX products_name_idx
ON products (LOWER(name));


-- 5. Product variants (individually sellable SKUs)
CREATE TABLE product_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_id UUID NOT NULL
        REFERENCES products(id) ON DELETE RESTRICT,

    variant_name TEXT NOT NULL,
    sku_code TEXT NOT NULL UNIQUE,

    -- QUANTITY: ordinary quantity tracking
    -- BATCH: batch tracking without expiry
    -- BATCH_EXPIRY: batch and expiry tracking
    -- SERIAL: serial-number tracking
    tracking_policy TEXT NOT NULL DEFAULT 'QUANTITY'
        CHECK (
            tracking_policy IN (
                'QUANTITY',
                'BATCH',
                'BATCH_EXPIRY',
                'SERIAL'
            )
        ),

    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX product_variants_product_idx
ON product_variants (product_id);

CREATE UNIQUE INDEX product_variants_name_unique
ON product_variants (product_id, LOWER(variant_name))
WHERE deleted_at IS NULL;


-- 6. Configurable product attribute definitions
CREATE TABLE product_attribute_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    category_id UUID
        REFERENCES product_categories(id) ON DELETE RESTRICT,

    name TEXT NOT NULL,

    data_type TEXT NOT NULL DEFAULT 'TEXT'
        CHECK (
            data_type IN (
                'TEXT',
                'NUMBER',
                'BOOLEAN',
                'DATE'
            )
        ),

    unit_label TEXT,
    is_required BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX product_attribute_global_name_unique
ON product_attribute_definitions (LOWER(name))
WHERE category_id IS NULL AND deleted_at IS NULL;

CREATE UNIQUE INDEX product_attribute_category_name_unique
ON product_attribute_definitions (category_id, LOWER(name))
WHERE category_id IS NOT NULL AND deleted_at IS NULL;


-- 7. Product variant attribute values
CREATE TABLE product_variant_attribute_values (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    product_variant_id UUID NOT NULL
        REFERENCES product_variants(id) ON DELETE RESTRICT,

    attribute_definition_id UUID NOT NULL
        REFERENCES product_attribute_definitions(id) ON DELETE RESTRICT,

    value_text TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT product_variant_attribute_value_unique
        UNIQUE (product_variant_id, attribute_definition_id)
);

CREATE INDEX product_variant_attribute_values_definition_idx
ON product_variant_attribute_values (attribute_definition_id);
