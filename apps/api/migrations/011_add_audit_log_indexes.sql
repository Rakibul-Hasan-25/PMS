
BEGIN;

CREATE INDEX IF NOT EXISTS idx_audit_logs_record_history
ON audit_logs (
    table_name,
    record_id,
    performed_at DESC,
    id DESC
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_performed_at
ON audit_logs (performed_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_performed_by
ON audit_logs (performed_by);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action
ON audit_logs (action);

INSERT INTO schema_migrations (migration_name)
VALUES ('011_add_audit_log_indexes.sql')
ON CONFLICT (migration_name) DO NOTHING;

COMMIT;
