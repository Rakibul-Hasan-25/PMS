-- Each cart line keeps its entered unit and price, while allocations record
-- the exact batches and stock movements used to fill it.
ALTER TABLE sale_items ADD COLUMN product_name_snapshot TEXT,
  ADD COLUMN variant_name_snapshot TEXT,
  ADD COLUMN unit_name_snapshot TEXT;
CREATE TABLE sale_item_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_item_id UUID NOT NULL REFERENCES sale_items(id) ON DELETE RESTRICT,
  product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
  batch_id UUID,
  stock_movement_id UUID NOT NULL UNIQUE REFERENCES stock_movements(id) ON DELETE RESTRICT,
  base_quantity NUMERIC(20,8) NOT NULL CHECK (base_quantity > 0),
  FOREIGN KEY (sale_item_id,product_variant_id) REFERENCES sale_items(id,product_variant_id) ON DELETE RESTRICT,
  FOREIGN KEY (batch_id,product_variant_id) REFERENCES inventory_batches(id,product_variant_id) ON DELETE RESTRICT
);
CREATE INDEX sale_item_allocations_item_idx ON sale_item_allocations(sale_item_id);

CREATE OR REPLACE FUNCTION validate_sale_item() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE current_policy TEXT; sale_status TEXT;
BEGIN
  SELECT tracking_policy INTO current_policy FROM product_variants WHERE id=NEW.product_variant_id;
  SELECT status INTO sale_status FROM sales WHERE id=NEW.sale_id;
  IF current_policy IS NULL OR sale_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Sale items require a valid variant and draft sale';
  END IF;
  IF current_policy IN ('QUANTITY','SERIAL') AND NEW.batch_id IS NOT NULL THEN
    RAISE EXCEPTION 'This product variant cannot use inventory batches';
  END IF;
  IF current_policy='SERIAL' AND (NEW.quantity<>1 OR NEW.conversion_factor<>1) THEN
    RAISE EXCEPTION 'Serial-tracked sale lines must represent one base unit';
  END IF;
  RETURN NEW;
END $$;
