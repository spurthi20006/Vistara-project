-- Phase 7 Migration: Shared Home Feed, Official Announcements, Targeting, Pinning & Interactions

CREATE TABLE IF NOT EXISTS posts (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    post_type       VARCHAR(30)  NOT NULL CHECK (post_type IN ('ADMIN_ANNOUNCEMENT', 'ALUMNI_POST', 'COMMUNITY_POST')),
    author_user_id  UUID         NOT NULL REFERENCES app_users(id),
    community_id    UUID         REFERENCES communities(id),
    title           VARCHAR(200) NOT NULL,
    content         TEXT         NOT NULL,
    category        VARCHAR(80),
    tags            TEXT[]       NOT NULL DEFAULT '{}',
    schedule_label  VARCHAR(180),
    link_url        TEXT,
    status          VARCHAR(20)  NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED', 'DELETED')),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_posts_type_status_created
    ON posts (post_type, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_posts_author
    ON posts (author_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS post_audiences (
    post_id          UUID        PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
    target_audience  VARCHAR(20) NOT NULL CHECK (target_audience IN ('STUDENTS', 'ALUMNI', 'BOTH')),
    all_branches     BOOLEAN     NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_post_audiences_target
    ON post_audiences (target_audience, all_branches);

CREATE TABLE IF NOT EXISTS post_branch_targets (
    post_id      UUID        NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    branch_code  VARCHAR(20) NOT NULL REFERENCES branches(code),
    PRIMARY KEY (post_id, branch_code)
);

CREATE TABLE IF NOT EXISTS post_attachments (
    id                    UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id               UUID         NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    attachment_type       VARCHAR(20)  NOT NULL CHECK (attachment_type IN ('PHOTO', 'VIDEO', 'FILE')),
    file_name             VARCHAR(255),
    mime_type             VARCHAR(120),
    size_bytes            BIGINT,
    storage_path          TEXT,
    public_or_signed_url  TEXT         NOT NULL,
    created_at            TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_post_attachments_post
    ON post_attachments (post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS post_pins (
    post_id            UUID         PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
    pinned_by_user_id  UUID         NOT NULL REFERENCES app_users(id),
    pinned_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_post_pins_pinned_at
    ON post_pins (pinned_at DESC);

CREATE TABLE IF NOT EXISTS post_likes (
    post_id     UUID         NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id     UUID         NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS post_comments (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id         UUID         NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_user_id  UUID         NOT NULL REFERENCES app_users(id),
    body            TEXT         NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_post_comments_post
    ON post_comments (post_id, created_at ASC);
