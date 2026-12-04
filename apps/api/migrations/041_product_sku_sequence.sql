-- Generates unique sequential numbers for newly created product variant SKUs.
-- Existing SKU values are not modified.

CREATE SEQUENCE IF NOT EXISTS product_variant_sku_seq
    START WITH 1
    INCREMENT BY 1
    NO CYCLE;