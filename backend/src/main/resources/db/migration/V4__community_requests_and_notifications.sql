-- Phase 5 Migration: Community Requests, Communities & Notifications

CREATE TABLE IF NOT EXISTS community_requests (
    id                      UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    requester_user_id       UUID         NOT NULL REFERENCES app_users(id),
    community_name          VARCHAR(150) NOT NULL,
    category                VARCHAR(80)  NOT NULL,
    branch_code             VARCHAR(20)  REFERENCES branches(code),
    description             TEXT         NOT NULL,
    purpose                 TEXT         NOT NULL,
    proposed_activities     TEXT         NOT NULL,
    logo_url                TEXT,
    location                VARCHAR(150),
    meeting_schedule        VARCHAR(150),
    community_email         VARCHAR(255) NOT NULL,
    pending_supabase_user_id UUID,
    status                  VARCHAR(20)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    submitted_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    reviewed_at             TIMESTAMPTZ,
    reviewed_by             UUID         REFERENCES app_users(id),
    rejection_reason        TEXT,
    approved_community_id   UUID
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_community_requests_email_active
    ON community_requests (LOWER(community_email))
    WHERE status <> 'REJECTED';

CREATE INDEX IF NOT EXISTS idx_community_requests_status
    ON community_requests (status, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_community_requests_requester
    ON community_requests (requester_user_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS communities (
    id                    UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    account_user_id       UUID         NOT NULL UNIQUE REFERENCES app_users(id),
    request_id            UUID         UNIQUE REFERENCES community_requests(id),
    name                  VARCHAR(150) NOT NULL,
    category              VARCHAR(80)  NOT NULL,
    branch_code           VARCHAR(20)  REFERENCES branches(code),
    logo_url              TEXT,
    banner_url            TEXT,
    description           TEXT         NOT NULL,
    purpose               TEXT,
    proposed_activities   TEXT,
    lead_name             VARCHAR(150),
    head_student_user_id  UUID         REFERENCES app_users(id),
    location              VARCHAR(150),
    meeting_schedule      VARCHAR(150),
    tags                  TEXT[]       NOT NULL DEFAULT '{}',
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

ALTER TABLE community_requests
    ADD CONSTRAINT fk_community_requests_approved_community
    FOREIGN KEY (approved_community_id) REFERENCES communities(id);

CREATE TABLE IF NOT EXISTS notifications (
    id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_user_id  UUID         NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    notification_type  VARCHAR(60)  NOT NULL,
    title              VARCHAR(180) NOT NULL,
    description        TEXT         NOT NULL,
    actor_user_id      UUID         REFERENCES app_users(id),
    community_id       UUID         REFERENCES communities(id),
    target_url         VARCHAR(255),
    is_read            BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
    ON notifications (recipient_user_id, is_read, created_at DESC);
