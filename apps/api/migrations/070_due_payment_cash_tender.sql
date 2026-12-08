-- Older records do not contain the cash tendered, so leave them unknown.
ALTER TABLE sale_due_payments ADD COLUMN cash_received NUMERIC(20,4);
ALTER TABLE sale_due_payments ADD COLUMN cash_change NUMERIC(20,4);
ALTER TABLE sale_due_payments ADD CONSTRAINT sale_due_cash_tender_check CHECK (
  (cash_received IS NULL AND cash_change IS NULL) OR
  (payment_method = 'CASH' AND cash_received IS NOT NULL AND cash_change IS NOT NULL AND cash_received >= amount AND cash_change = cash_received - amount)
);
