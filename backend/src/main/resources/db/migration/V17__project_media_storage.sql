-- Phase 15D: Project media storage paths and multi-screenshot gallery support

ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS thumbnail_storage_path TEXT,
    ADD COLUMN IF NOT EXISTS video_storage_path TEXT;

CREATE TABLE IF NOT EXISTS project_screenshots (
    id             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id     UUID          NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    storage_path   TEXT          NOT NULL,
    url            TEXT          NOT NULL,
    file_name      VARCHAR(255),
    mime_type      VARCHAR(120),
    size_bytes     BIGINT,
    display_order  INTEGER       NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_project_screenshots_project
    ON project_screenshots (project_id, display_order ASC, created_at ASC);
