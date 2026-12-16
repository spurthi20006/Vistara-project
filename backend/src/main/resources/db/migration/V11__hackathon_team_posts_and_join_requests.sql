CREATE TABLE hackathon_team_posts (
    id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_user_id     UUID         NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    hackathon_name      VARCHAR(200) NOT NULL,
    description         TEXT         NOT NULL,
    required_skills     TEXT[]       NOT NULL DEFAULT '{}',
    capacity            SMALLINT     NOT NULL DEFAULT 4 CHECK (capacity = 4),
    visibility          VARCHAR(20)  NOT NULL CHECK (visibility IN ('PUBLIC', 'CONNECTIONS_ONLY')),
    status              VARCHAR(20)  NOT NULL CHECK (status IN ('OPEN', 'FULL', 'EXPIRED', 'CLOSED')),
    validity_days       SMALLINT     NOT NULL CHECK (validity_days BETWEEN 1 AND 30),
    expires_at          TIMESTAMPTZ  NOT NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CHECK (cardinality(required_skills) > 0)
);

CREATE INDEX idx_hackathon_team_posts_discovery
    ON hackathon_team_posts (status, expires_at, created_at DESC);

CREATE INDEX idx_hackathon_team_posts_creator
    ON hackathon_team_posts (creator_user_id, created_at DESC);

CREATE INDEX idx_hackathon_team_posts_skills
    ON hackathon_team_posts USING GIN (required_skills);

CREATE TABLE hackathon_join_requests (
    id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    team_post_id        UUID         NOT NULL REFERENCES hackathon_team_posts(id) ON DELETE RESTRICT,
    applicant_user_id   UUID         NOT NULL REFERENCES app_users(id) ON DELETE RESTRICT,
    joining_message     VARCHAR(1000),
    status              VARCHAR(20)  NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED')),
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    reviewed_at         TIMESTAMPTZ,
    reviewer_user_id    UUID         REFERENCES app_users(id) ON DELETE RESTRICT,
    CHECK (
        (status = 'PENDING' AND reviewed_at IS NULL AND reviewer_user_id IS NULL)
        OR
        (status IN ('ACCEPTED', 'REJECTED') AND reviewed_at IS NOT NULL AND reviewer_user_id IS NOT NULL)
    )
);

CREATE INDEX idx_hackathon_join_requests_post_status_created
    ON hackathon_join_requests (team_post_id, status, created_at ASC);

CREATE INDEX idx_hackathon_join_requests_applicant_created
    ON hackathon_join_requests (applicant_user_id, created_at DESC);

CREATE UNIQUE INDEX uq_hackathon_join_requests_pending
    ON hackathon_join_requests (team_post_id, applicant_user_id)
    WHERE status = 'PENDING';

CREATE UNIQUE INDEX uq_hackathon_join_requests_accepted
    ON hackathon_join_requests (team_post_id, applicant_user_id)
    WHERE status = 'ACCEPTED';
