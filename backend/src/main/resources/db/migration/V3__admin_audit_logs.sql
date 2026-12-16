-- Phase 4 Migration: Immutable Admin Audit Ledger

CREATE TABLE IF NOT EXISTS audit_logs (
    id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    action_type         VARCHAR(80)  NOT NULL,
    admin_user_id       UUID         NOT NULL REFERENCES app_users(id),
    target_entity_type  VARCHAR(60)  NOT NULL,
    target_id           UUID,
    target_email        VARCHAR(255),
    target_role         VARCHAR(20),
    reason              TEXT,
    details_json        JSONB        NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at
    ON audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action_type
    ON audit_logs (action_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_admin_user
    ON audit_logs (admin_user_id, created_at DESC);
