-- Individual serial reconciliation is kept separate from quantity count lines.
CREATE TABLE serial_stock_counts (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 count_number TEXT NOT NULL UNIQUE,
 location_id UUID NOT NULL REFERENCES inventory_locations(id) ON DELETE RESTRICT,
 status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','IN_PROGRESS','SUBMITTED','APPROVED','REJECTED','POSTED','CANCELLED')),
 notes TEXT, rejection_reason TEXT,
 created_by TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
 updated_by TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE serial_stock_count_variants (
 count_id UUID NOT NULL REFERENCES serial_stock_counts(id) ON DELETE RESTRICT,
 product_variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
 snapshot_revision BIGINT NOT NULL DEFAULT -1,
 PRIMARY KEY (count_id,product_variant_id)
);
CREATE TABLE serial_stock_count_items (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 count_id UUID NOT NULL REFERENCES serial_stock_counts(id) ON DELETE RESTRICT,
 product_variant_id UUID NOT NULL,
 inventory_serial_id UUID NOT NULL,
 observation TEXT CHECK (observation IN ('PRESENT','MISSING')),
 reason TEXT,
 UNIQUE (count_id,inventory_serial_id),
 FOREIGN KEY (count_id,product_variant_id) REFERENCES serial_stock_count_variants(count_id,product_variant_id) ON DELETE RESTRICT,
 FOREIGN KEY (inventory_serial_id,product_variant_id) REFERENCES inventory_serials(id,product_variant_id) ON DELETE RESTRICT,
 CHECK (observation IS DISTINCT FROM 'MISSING' OR NULLIF(BTRIM(reason),'') IS NOT NULL)
);
CREATE INDEX serial_stock_counts_location_idx ON serial_stock_counts(location_id,created_at DESC);
CREATE INDEX serial_stock_count_items_count_idx ON serial_stock_count_items(count_id);

CREATE FUNCTION protect_posted_serial_stock_count() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status='POSTED' THEN RAISE EXCEPTION 'Posted serial stock counts are immutable'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER serial_stock_counts_immutable BEFORE UPDATE OR DELETE ON serial_stock_counts FOR EACH ROW EXECUTE FUNCTION protect_posted_serial_stock_count();

CREATE FUNCTION guard_serial_stock_count_child() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE old_status TEXT; new_status TEXT;
BEGIN
  IF TG_OP IN ('UPDATE','DELETE') THEN
    SELECT status INTO old_status FROM serial_stock_counts WHERE id=OLD.count_id;
    IF old_status NOT IN ('DRAFT','IN_PROGRESS') THEN RAISE EXCEPTION 'Serial count items are frozen after submission'; END IF;
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN
    SELECT status INTO new_status FROM serial_stock_counts WHERE id=NEW.count_id;
    IF new_status NOT IN ('DRAFT','IN_PROGRESS') THEN RAISE EXCEPTION 'Serial count items can only be changed during a draft or count'; END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER serial_count_items_guard BEFORE INSERT OR UPDATE OR DELETE ON serial_stock_count_items FOR EACH ROW EXECUTE FUNCTION guard_serial_stock_count_child();
CREATE TRIGGER serial_count_variants_guard BEFORE INSERT OR UPDATE OR DELETE ON serial_stock_count_variants FOR EACH ROW EXECUTE FUNCTION guard_serial_stock_count_child();
