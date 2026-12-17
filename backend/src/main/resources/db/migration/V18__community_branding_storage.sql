-- Phase 15E: Community branding storage path tracking for logo and banner uploads

ALTER TABLE communities
    ADD COLUMN IF NOT EXISTS logo_storage_path TEXT,
    ADD COLUMN IF NOT EXISTS banner_storage_path TEXT;
