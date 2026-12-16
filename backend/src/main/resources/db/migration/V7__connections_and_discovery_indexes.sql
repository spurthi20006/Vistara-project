-- Phase 8 Migration: User Connections & Discovery Search Indexes

CREATE TABLE IF NOT EXISTS user_connections (
    id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    requester_user_id  UUID         NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    recipient_user_id  UUID         NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    status             VARCHAR(20)  NOT NULL CHECK (status IN ('PENDING', 'CONNECTED')),
    created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_user_connections_distinct CHECK (requester_user_id <> recipient_user_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_connections_unordered_pair
    ON user_connections (LEAST(requester_user_id, recipient_user_id), GREATEST(requester_user_id, recipient_user_id));

CREATE INDEX IF NOT EXISTS idx_user_connections_requester_status
    ON user_connections (requester_user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_connections_recipient_status
    ON user_connections (recipient_user_id, status, updated_at DESC);

-- Discovery & directory search indexes
CREATE INDEX IF NOT EXISTS idx_student_profiles_skills_gin
    ON student_profiles USING GIN (skills);

CREATE INDEX IF NOT EXISTS idx_student_profiles_interests_gin
    ON student_profiles USING GIN (interests);

CREATE INDEX IF NOT EXISTS idx_student_profiles_looking_for_team
    ON student_profiles (looking_for_team, branch_code);

CREATE INDEX IF NOT EXISTS idx_alumni_profiles_skills_gin
    ON alumni_profiles USING GIN (skills);

CREATE INDEX IF NOT EXISTS idx_alumni_profiles_mentorship_topics_gin
    ON alumni_profiles USING GIN (mentorship_topics);

CREATE INDEX IF NOT EXISTS idx_alumni_profiles_graduation_year
    ON alumni_profiles (graduation_year);
