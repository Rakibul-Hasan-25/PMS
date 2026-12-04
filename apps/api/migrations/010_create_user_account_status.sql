
BEGIN;

CREATE TABLE user_account_status (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    user_id TEXT NOT NULL UNIQUE
        REFERENCES "user"(id) ON DELETE RESTRICT,

    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'SUSPENDED')),

    suspension_reason TEXT,

    changed_by TEXT
        REFERENCES "user"(id) ON DELETE SET NULL,

    suspended_at TIMESTAMPTZ,
    reactivated_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_suspension_timestamp
        CHECK (
            (status = 'ACTIVE' AND suspended_at IS NULL)
            OR
            (status = 'SUSPENDED' AND suspended_at IS NOT NULL)
        )
);

CREATE INDEX idx_user_account_status_status
    ON user_account_status(status);

CREATE INDEX idx_user_account_status_changed_by
    ON user_account_status(changed_by);

INSERT INTO schema_migrations (migration_name)
VALUES ('010_create_user_account_status.sql')
ON CONFLICT (migration_name) DO NOTHING;

COMMIT;
