CREATE TABLE IF NOT EXISTS hackathons (
    id                      UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    title                   VARCHAR(200)  NOT NULL,
    banner                  VARCHAR(2000),
    date_label              VARCHAR(150),
    event_mode              VARCHAR(80),
    location                VARCHAR(200),
    prize_pool              VARCHAR(150),
    tracks                  TEXT[]        NOT NULL DEFAULT '{}',
    eligibility             TEXT,
    registration_deadline   VARCHAR(150),
    schedule                JSONB         NOT NULL DEFAULT '[]'::jsonb,
    sponsors                JSONB         NOT NULL DEFAULT '[]'::jsonb,
    description             TEXT,
    status                  VARCHAR(20)   NOT NULL DEFAULT 'PUBLISHED'
        CHECK (status IN ('DRAFT', 'PUBLISHED', 'CLOSED')),
    created_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_hackathons_status_created
    ON hackathons (status, created_at DESC);

CREATE TABLE IF NOT EXISTS hackathon_applications (
    id                       UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    hackathon_id             UUID          REFERENCES hackathons(id) ON DELETE SET NULL,
    hackathon_title          VARCHAR(200)  NOT NULL,
    hackathon_url            VARCHAR(2000),
    team_finder_deadline     DATE          NOT NULL,
    other_info               TEXT,
    team_name                VARCHAR(150)  NOT NULL,
    lead_name                VARCHAR(150)  NOT NULL,
    lead_email               VARCHAR(255)  NOT NULL,
    domain                   VARCHAR(120)  NOT NULL,
    project_type             VARCHAR(80)   NOT NULL,
    member_count             SMALLINT      NOT NULL CHECK (member_count BETWEEN 2 AND 4),
    pitch                    TEXT          NOT NULL,
    status                   VARCHAR(20)   NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
    visibility               VARCHAR(20)   NOT NULL DEFAULT 'PUBLIC'
        CHECK (visibility IN ('PUBLIC', 'CONNECTIONS', 'DEPARTMENT')),
    target_departments       TEXT[]        NOT NULL DEFAULT '{}',
    submitted_by_user_id     UUID          NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    submitted_at             TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CHECK (visibility <> 'DEPARTMENT' OR cardinality(target_departments) > 0)
);

CREATE INDEX IF NOT EXISTS idx_hackathon_apps_submitted
    ON hackathon_applications (submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_hackathon_apps_owner
    ON hackathon_applications (submitted_by_user_id, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_hackathon_apps_event
    ON hackathon_applications (hackathon_id, submitted_at DESC);
