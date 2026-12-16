-- Phase 3 Migration: Core User Accounts & Role-Specific Profiles
-- Reconciles app_users, student_profiles, student_certificates, student_experiences, and alumni_profiles

CREATE TABLE IF NOT EXISTS app_users (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    supabase_user_id  UUID         NOT NULL UNIQUE,
    email             VARCHAR(255) NOT NULL,
    full_name         VARCHAR(150) NOT NULL,
    role              VARCHAR(20)  NOT NULL CHECK (role IN ('STUDENT', 'ALUMNI', 'COMMUNITY', 'ADMIN')),
    account_status    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE', 'SUSPENDED')),
    avatar_url        TEXT,
    suspended_reason  TEXT,
    suspended_at      TIMESTAMPTZ,
    suspended_by      UUID         REFERENCES app_users(id),
    deleted_at        TIMESTAMPTZ,
    deleted_by        UUID         REFERENCES app_users(id),
    deletion_reason   TEXT,
    utm_source        VARCHAR(120),
    utm_medium        VARCHAR(120),
    utm_campaign      VARCHAR(120),
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_app_users_email_lower
    ON app_users (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_app_users_role_status
    ON app_users (role, account_status)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS student_profiles (
    user_id              UUID        PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
    usn                  VARCHAR(20),
    branch_code          VARCHAR(20) NOT NULL REFERENCES branches(code),
    academic_year        VARCHAR(50),
    graduation_year      INTEGER,
    bio                  TEXT,
    skills               TEXT[]      NOT NULL DEFAULT '{}',
    interests            TEXT[]      NOT NULL DEFAULT '{}',
    linkedin_url         TEXT,
    github_url           TEXT,
    portfolio_url        TEXT,
    resume_storage_path  TEXT,
    resume_url           TEXT,
    resume_file_name     VARCHAR(255),
    resume_size_bytes    BIGINT,
    looking_for_team     BOOLEAN     NOT NULL DEFAULT FALSE,
    preferred_track      VARCHAR(120),
    teammate_deadline    DATE,
    teammate_note        TEXT,
    teammate_visibility  VARCHAR(20) NOT NULL DEFAULT 'PUBLIC' CHECK (teammate_visibility IN ('PUBLIC', 'CONNECTIONS', 'DEPARTMENT')),
    teammate_branches    TEXT[]      NOT NULL DEFAULT '{}',
    verification_status  VARCHAR(20) NOT NULL DEFAULT 'UNVERIFIED' CHECK (verification_status IN ('UNVERIFIED', 'VERIFIED')),
    verified_at          TIMESTAMPTZ,
    verified_by          UUID        REFERENCES app_users(id),
    verification_reason  TEXT,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_profiles_usn_upper
    ON student_profiles (UPPER(usn))
    WHERE usn IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_student_profiles_branch
    ON student_profiles (branch_code);

CREATE TABLE IF NOT EXISTS student_certificates (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    student_user_id  UUID         NOT NULL REFERENCES student_profiles(user_id) ON DELETE CASCADE,
    title            VARCHAR(180) NOT NULL,
    issuer           VARCHAR(150) NOT NULL,
    credential_url   TEXT,
    issue_date       DATE,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_certificates_student
    ON student_certificates (student_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS student_experiences (
    id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    student_user_id  UUID         NOT NULL REFERENCES student_profiles(user_id) ON DELETE CASCADE,
    role_title       VARCHAR(150) NOT NULL,
    company          VARCHAR(150) NOT NULL,
    duration_label   VARCHAR(100),
    description      TEXT,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_student_experiences_student
    ON student_experiences (student_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS alumni_profiles (
    user_id              UUID         PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
    usn                  VARCHAR(20),
    branch_code          VARCHAR(20)  NOT NULL REFERENCES branches(code),
    graduation_year      INTEGER      NOT NULL,
    company              VARCHAR(150) NOT NULL,
    job_role             VARCHAR(150) NOT NULL,
    location             VARCHAR(150),
    bio                  TEXT,
    skills               TEXT[]       NOT NULL DEFAULT '{}',
    mentorship_topics    TEXT[]       NOT NULL DEFAULT '{}',
    linkedin_url         TEXT,
    github_url           TEXT,
    portfolio_url        TEXT,
    verification_status  VARCHAR(20)  NOT NULL DEFAULT 'PENDING' CHECK (verification_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    verification_note    TEXT,
    submitted_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    verified_at          TIMESTAMPTZ,
    verified_by          UUID         REFERENCES app_users(id),
    verification_reason  TEXT,
    updated_at           TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alumni_profiles_branch
    ON alumni_profiles (branch_code);

CREATE INDEX IF NOT EXISTS idx_alumni_profiles_verification
    ON alumni_profiles (verification_status);
