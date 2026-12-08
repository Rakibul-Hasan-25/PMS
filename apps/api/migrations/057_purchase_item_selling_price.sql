-- Price recorded for one selected purchase unit. The purchase item's saved
-- conversion_factor can be used to derive a price per base unit later.
ALTER TABLE purchase_items
ADD COLUMN selling_price NUMERIC(20, 4)
  CHECK (selling_price IS NULL OR selling_price >= 0);
