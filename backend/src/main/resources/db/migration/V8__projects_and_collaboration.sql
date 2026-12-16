-- Phase 9 Migration: Projects, Alumni Support Attribution & Likes

CREATE TABLE IF NOT EXISTS projects (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id   UUID          NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    title           VARCHAR(200)  NOT NULL,
    domain          VARCHAR(100)  NOT NULL,
    thumbnail_url   TEXT,
    video_url       TEXT,
    summary         VARCHAR(400)  NOT NULL,
    description     TEXT          NOT NULL,
    tech_stack      TEXT[]        NOT NULL DEFAULT '{}',
    team_members    TEXT[]        NOT NULL DEFAULT '{}',
    github_url      TEXT          NOT NULL,
    deployment_url  TEXT          NOT NULL,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_owner_created
    ON projects (owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_domain_updated
    ON projects (domain, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_projects_tech_stack_gin
    ON projects USING GIN (tech_stack);

CREATE TABLE IF NOT EXISTS project_alumni_supports (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id      UUID          NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    alumni_user_id  UUID          REFERENCES app_users(id) ON DELETE CASCADE,
    alumni_name     VARCHAR(150)  NOT NULL,
    company         VARCHAR(150),
    job_role        VARCHAR(150),
    support_role    VARCHAR(30)   NOT NULL CHECK (support_role IN ('MENTORED_BY', 'GUIDED_BY', 'FUNDED_BY')),
    joined_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_alumni_supports_project_user
    ON project_alumni_supports (project_id, alumni_user_id)
    WHERE alumni_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_project_alumni_supports_project
    ON project_alumni_supports (project_id, joined_at ASC);

CREATE TABLE IF NOT EXISTS project_likes (
    project_id  UUID         NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id     UUID         NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, user_id)
);
