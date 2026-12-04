
BEGIN;

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    table_name TEXT NOT NULL,
    record_id UUID NOT NULL,

    action TEXT NOT NULL CHECK (
        action IN (
            'CREATE',
            'UPDATE',
            'DELETE',
            'RESTORE',
            'ACTIVATE',
            'DEACTIVATE'
        )
    ),

    old_values JSONB,
    new_values JSONB,

    performed_by TEXT,
    performed_role TEXT,
    permission_used TEXT,

    performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    ip_address INET
);

CREATE INDEX idx_audit_logs_record
ON audit_logs (table_name, record_id, performed_at DESC);

CREATE INDEX idx_audit_logs_performed_by
ON audit_logs (performed_by, performed_at DESC);

CREATE INDEX idx_audit_logs_performed_at
ON audit_logs (performed_at DESC);

CREATE INDEX idx_audit_logs_performed_role
ON audit_logs (performed_role);

COMMIT;
