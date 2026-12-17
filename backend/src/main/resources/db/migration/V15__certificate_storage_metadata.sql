-- Phase 15C: Storage metadata for user avatars and student certificates

ALTER TABLE app_users
    ADD COLUMN IF NOT EXISTS avatar_storage_path TEXT;

ALTER TABLE student_certificates
    ADD COLUMN IF NOT EXISTS storage_path TEXT,
    ADD COLUMN IF NOT EXISTS file_name VARCHAR(255),
    ADD COLUMN IF NOT EXISTS mime_type VARCHAR(120),
    ADD COLUMN IF NOT EXISTS size_bytes BIGINT;
