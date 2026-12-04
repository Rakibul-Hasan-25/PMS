
-- =====================================================
-- MIGRATION 009
-- User invitations
-- =====================================================

CREATE TABLE user_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    invited_name VARCHAR(200) NOT NULL,
    email VARCHAR(255) NOT NULL,

    role_id UUID NOT NULL
        REFERENCES roles(id)
        ON DELETE RESTRICT,

    -- SHA-256 hash of the invitation token.
    -- Never store the original token.
    token_hash BYTEA NOT NULL UNIQUE
        CHECK (octet_length(token_hash) = 32),

    invited_by TEXT NOT NULL
        REFERENCES "user"(id)
        ON DELETE RESTRICT,

    accepted_user_id TEXT
        REFERENCES "user"(id)
        ON DELETE SET NULL,

    expires_at TIMESTAMPTZ NOT NULL,

    accepted_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_invitation_expiry
        CHECK (expires_at > created_at),

    CONSTRAINT chk_invitation_state
        CHECK (
            NOT (
                accepted_at IS NOT NULL
                AND revoked_at IS NOT NULL
            )
        ),

    CONSTRAINT chk_invitation_acceptance
        CHECK (
            (accepted_at IS NULL AND accepted_user_id IS NULL)
            OR
            (accepted_at IS NOT NULL AND accepted_user_id IS NOT NULL)
        )
);

-- Prevent multiple active invitations for the same email.
-- An existing invitation must be accepted or revoked
-- before another invitation can be created for that email.

CREATE UNIQUE INDEX uq_user_invitations_pending_email
    ON user_invitations (LOWER(email))
    WHERE accepted_at IS NULL
      AND revoked_at IS NULL;

-- Useful for listing invitations by recipient.
CREATE INDEX idx_user_invitations_email
    ON user_invitations (LOWER(email));

-- Useful for listing invitations created by an Owner.
CREATE INDEX idx_user_invitations_invited_by
    ON user_invitations (invited_by);

-- Useful for finding expired invitations.
CREATE INDEX idx_user_invitations_expires_at
    ON user_invitations (expires_at);

-- Register migration.
INSERT INTO schema_migrations (migration_name)
VALUES ('009_create_user_invitations.sql')
ON CONFLICT (migration_name) DO NOTHING;
