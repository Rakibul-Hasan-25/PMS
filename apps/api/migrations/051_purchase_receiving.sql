-- Existing drafts can be assigned a receiving location before receipt.
ALTER TABLE purchases ADD COLUMN location_id UUID REFERENCES inventory_locations(id) ON DELETE RESTRICT;
CREATE INDEX purchases_location_idx ON purchases(location_id,purchase_date DESC);
ALTER TABLE purchase_payments ADD COLUMN idempotency_key UUID UNIQUE;

INSERT INTO permissions(code,module,description) VALUES
 ('purchase.view','purchase','View suppliers and purchases'),
 ('purchase.manage','purchase','Manage suppliers and draft purchases'),
 ('purchase.receive','purchase','Receive purchases into stock'),
 ('purchase.payment.manage','purchase','Record purchase payments')
ON CONFLICT (code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id)
SELECT r.id,p.id FROM roles r CROSS JOIN permissions p
WHERE r.code IN ('OWNER','MANAGER') AND p.module='purchase'
ON CONFLICT (role_id,permission_id) DO NOTHING;

-- Application workflows must never rewrite an already received invoice.
CREATE FUNCTION protect_received_purchase() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status='RECEIVED' THEN RAISE EXCEPTION 'Received purchases are immutable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER purchases_received_immutable BEFORE UPDATE OR DELETE ON purchases FOR EACH ROW EXECUTE FUNCTION protect_received_purchase();
