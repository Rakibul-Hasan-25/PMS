ALTER TABLE pos_settings ADD COLUMN return_window_days INTEGER NOT NULL DEFAULT 7 CHECK(return_window_days BETWEEN 0 AND 3650);
ALTER TABLE pos_sale_returns DROP CONSTRAINT pos_sale_returns_settlement_method_check;
ALTER TABLE pos_sale_returns ADD CONSTRAINT pos_sale_returns_settlement_method_check CHECK(settlement_method IN ('CASH_REFUND','NO_REFUND','CUSTOMER_CREDIT'));
-- Existing cash/no-refund records remain historical, but new or changed
-- records must follow the store-credit policy.
ALTER TABLE pos_sale_returns ADD CONSTRAINT pos_sale_returns_credit_only CHECK(settlement_method='CUSTOMER_CREDIT' AND refund_amount=0) NOT VALID;
ALTER TABLE pos_sale_returns ADD COLUMN credit_customer_id UUID REFERENCES customers(id) ON DELETE RESTRICT,
 ADD COLUMN credit_amount NUMERIC(20,4) NOT NULL DEFAULT 0 CHECK(credit_amount>=0);
ALTER TABLE customer_credit_entries ADD COLUMN pos_return_id UUID REFERENCES pos_sale_returns(id) ON DELETE RESTRICT;
ALTER TABLE customer_credit_entries DROP CONSTRAINT customer_credit_entries_entry_type_check;
ALTER TABLE customer_credit_entries ADD CONSTRAINT customer_credit_entries_entry_type_check CHECK(entry_type IN ('SALE_RETURN','MANUAL_CREDIT','MANUAL_DEBIT','POS_SALE_RETURN'));
ALTER TABLE customer_credit_entries DROP CONSTRAINT customer_credit_entries_type_check;
ALTER TABLE customer_credit_entries ADD CONSTRAINT customer_credit_entries_type_check CHECK(
 (entry_type='SALE_RETURN' AND amount_delta>0 AND sales_return_id IS NOT NULL AND pos_return_id IS NULL) OR
 (entry_type='POS_SALE_RETURN' AND amount_delta>0 AND pos_return_id IS NOT NULL AND sales_return_id IS NULL) OR
 (entry_type='MANUAL_CREDIT' AND amount_delta>0 AND sales_return_id IS NULL AND pos_return_id IS NULL) OR
 (entry_type='MANUAL_DEBIT' AND amount_delta<0 AND sales_return_id IS NULL AND pos_return_id IS NULL));
CREATE UNIQUE INDEX customer_credit_pos_return_unique ON customer_credit_entries(pos_return_id) WHERE pos_return_id IS NOT NULL;
CREATE FUNCTION validate_pos_return_credit() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.entry_type='POS_SALE_RETURN' AND NOT EXISTS(SELECT 1 FROM pos_sale_returns r WHERE r.id=NEW.pos_return_id AND r.settlement_method='CUSTOMER_CREDIT' AND r.credit_customer_id=NEW.customer_id AND r.credit_amount=NEW.amount_delta) THEN
   RAISE EXCEPTION 'Store credit must match the recorded return';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER customer_credit_pos_return_validate BEFORE INSERT ON customer_credit_entries FOR EACH ROW EXECUTE FUNCTION validate_pos_return_credit();
CREATE FUNCTION ensure_pos_return_credit_entry() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.settlement_method='CUSTOMER_CREDIT' AND NEW.credit_amount>0 AND NOT EXISTS(SELECT 1 FROM customer_credit_entries e WHERE e.pos_return_id=NEW.id AND e.customer_id=NEW.credit_customer_id AND e.amount_delta=NEW.credit_amount AND e.entry_type='POS_SALE_RETURN') THEN
   RAISE EXCEPTION 'Store-credit return requires a matching credit entry';
 END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER pos_return_credit_entry_check AFTER INSERT OR UPDATE ON pos_sale_returns DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ensure_pos_return_credit_entry();
INSERT INTO permissions(code,module,description) VALUES ('sales.return_policy.manage','sales','Configure the return window') ON CONFLICT(code) DO NOTHING;
INSERT INTO role_permissions(role_id,permission_id) SELECT r.id,p.id FROM roles r JOIN permissions p ON p.code='sales.return_policy.manage' WHERE r.code IN ('OWNER','MANAGER') ON CONFLICT(role_id,permission_id) DO NOTHING;
