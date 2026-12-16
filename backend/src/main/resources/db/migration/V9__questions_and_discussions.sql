-- Phase 10: Questions and technical discussions

CREATE TABLE IF NOT EXISTS questions (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    author_user_id  UUID          NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    title           VARCHAR(200)  NOT NULL,
    body            TEXT          NOT NULL,
    tag             VARCHAR(30)   NOT NULL CHECK (tag IN ('INTERNSHIPS', 'ACCESSIBILITY', 'RESEARCH', 'CAMPUS_LIFE')),
    status          VARCHAR(20)   NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED', 'REMOVED')),
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_questions_tag_created
    ON questions (tag, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_questions_author_created
    ON questions (author_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_questions_title
    ON questions USING GIN (to_tsvector('english', title));

CREATE INDEX IF NOT EXISTS idx_questions_body
    ON questions USING GIN (to_tsvector('english', body));

CREATE TABLE IF NOT EXISTS question_answers (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id     UUID          NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    author_user_id  UUID          NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    body            TEXT          NOT NULL,
    status          VARCHAR(20)   NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED', 'REMOVED')),
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_question_answers_question_created
    ON question_answers (question_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_question_answers_author_created
    ON question_answers (author_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS question_upvotes (
    question_id  UUID  NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    user_id      UUID  NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (question_id, user_id)
);
