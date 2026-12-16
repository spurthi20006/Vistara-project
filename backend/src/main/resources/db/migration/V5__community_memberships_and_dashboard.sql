-- Phase 6 Migration: Community Memberships & 10-Section Community Dashboard Operations

CREATE TABLE IF NOT EXISTS community_memberships (
    id                   UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id         UUID         NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    student_user_id      UUID         REFERENCES app_users(id) ON DELETE CASCADE,
    member_name          VARCHAR(150) NOT NULL,
    member_email         VARCHAR(255) NOT NULL,
    department           VARCHAR(120),
    academic_year        VARCHAR(50),
    member_role          VARCHAR(80)  NOT NULL DEFAULT 'Member',
    responsibility       VARCHAR(255) NOT NULL DEFAULT 'General community participation',
    member_status        VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE' CHECK (member_status IN ('ACTIVE', 'INACTIVE')),
    application_status   VARCHAR(20)  NOT NULL DEFAULT 'PENDING' CHECK (application_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    application_message  TEXT,
    engagement_score     INTEGER      NOT NULL DEFAULT 0,
    requested_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    reviewed_at          TIMESTAMPTZ,
    reviewed_by_user_id  UUID         REFERENCES app_users(id),
    joined_at            TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_community_memberships_student
    ON community_memberships (community_id, student_user_id)
    WHERE student_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_community_memberships_email
    ON community_memberships (community_id, LOWER(member_email));

CREATE INDEX IF NOT EXISTS idx_community_memberships_status
    ON community_memberships (community_id, application_status, requested_at DESC);

CREATE TABLE IF NOT EXISTS community_internal_announcements (
    id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id   UUID         NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    title          VARCHAR(180) NOT NULL,
    content        TEXT         NOT NULL,
    audience       VARCHAR(80)  NOT NULL DEFAULT 'All Members',
    status         VARCHAR(20)  NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED', 'SCHEDULED', 'DRAFT')),
    scheduled_for  TIMESTAMPTZ,
    pinned         BOOLEAN      NOT NULL DEFAULT FALSE,
    views_count    INTEGER      NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_announcements_community
    ON community_internal_announcements (community_id, pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS community_events (
    id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id  UUID         NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    title         VARCHAR(180) NOT NULL,
    event_date    DATE         NOT NULL,
    event_time    VARCHAR(20)  NOT NULL DEFAULT '16:00',
    venue         VARCHAR(150) NOT NULL,
    capacity      INTEGER      NOT NULL DEFAULT 50 CHECK (capacity > 0),
    description   TEXT,
    status        VARCHAR(20)  NOT NULL DEFAULT 'UPCOMING' CHECK (status IN ('UPCOMING', 'COMPLETED', 'DRAFT')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_events_community
    ON community_events (community_id, event_date ASC);

CREATE TABLE IF NOT EXISTS community_event_registrations (
    id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id           UUID         NOT NULL REFERENCES community_events(id) ON DELETE CASCADE,
    student_user_id    UUID         REFERENCES app_users(id) ON DELETE SET NULL,
    member_name        VARCHAR(150) NOT NULL,
    member_email       VARCHAR(255) NOT NULL,
    attendance_status  VARCHAR(20)  NOT NULL DEFAULT 'REGISTERED' CHECK (attendance_status IN ('REGISTERED', 'CHECKED_IN', 'ABSENT')),
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_comm_event_reg_email
    ON community_event_registrations (event_id, LOWER(member_email));

CREATE TABLE IF NOT EXISTS community_tasks (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id      UUID         NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    title             VARCHAR(180) NOT NULL,
    assignee_name     VARCHAR(150) NOT NULL,
    assignee_user_id  UUID         REFERENCES app_users(id) ON DELETE SET NULL,
    priority          VARCHAR(20)  NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('HIGH', 'MEDIUM', 'LOW')),
    deadline          DATE,
    status            VARCHAR(20)  NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'IN_PROGRESS', 'COMPLETED')),
    notes             TEXT,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_tasks_community
    ON community_tasks (community_id, status, deadline ASC);

CREATE TABLE IF NOT EXISTS community_discussions (
    id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id       UUID         NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    author_user_id     UUID         REFERENCES app_users(id) ON DELETE SET NULL,
    author_name        VARCHAR(150) NOT NULL,
    author_role_label  VARCHAR(80)  NOT NULL DEFAULT 'Member',
    discussion_type    VARCHAR(20)  NOT NULL DEFAULT 'QUERY' CHECK (discussion_type IN ('QUERY', 'SUGGESTION', 'FEEDBACK')),
    subject            VARCHAR(180) NOT NULL,
    message            TEXT         NOT NULL,
    status             VARCHAR(20)  NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED')),
    reply              TEXT,
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_discussions_community
    ON community_discussions (community_id, created_at DESC);

CREATE TABLE IF NOT EXISTS community_resources (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id      UUID         NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    title             VARCHAR(180) NOT NULL,
    category          VARCHAR(80)  NOT NULL,
    file_name         VARCHAR(255),
    file_size_label   VARCHAR(40),
    size_bytes        BIGINT,
    storage_path      TEXT,
    external_url      TEXT,
    uploaded_by_name  VARCHAR(150) NOT NULL,
    description       TEXT,
    uploaded_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_resources_community
    ON community_resources (community_id, uploaded_at DESC);

CREATE TABLE IF NOT EXISTS community_meetings (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id     UUID         NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    title            VARCHAR(180) NOT NULL,
    meeting_date     DATE         NOT NULL,
    meeting_time     VARCHAR(20)  NOT NULL DEFAULT '17:00',
    location         VARCHAR(150) NOT NULL,
    status           VARCHAR(20)  NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'COMPLETED')),
    attendees_count  INTEGER      NOT NULL DEFAULT 5 CHECK (attendees_count >= 0),
    agenda           TEXT[]       NOT NULL DEFAULT '{}',
    minutes          TEXT,
    decisions        TEXT[]       NOT NULL DEFAULT '{}',
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_meetings_community
    ON community_meetings (community_id, meeting_date DESC);

CREATE TABLE IF NOT EXISTS community_activity_logs (
    id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    community_id   UUID         NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
    category       VARCHAR(60)  NOT NULL,
    action         VARCHAR(120) NOT NULL,
    detail         TEXT         NOT NULL,
    actor_name     VARCHAR(150) NOT NULL,
    actor_user_id  UUID         REFERENCES app_users(id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comm_activity_community
    ON community_activity_logs (community_id, created_at DESC);
