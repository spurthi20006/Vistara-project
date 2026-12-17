-- Phase 15C.1: Student-controlled resume sharing with verified Alumni

ALTER TABLE student_profiles
    ADD COLUMN IF NOT EXISTS allow_alumni_resume_access BOOLEAN NOT NULL DEFAULT FALSE;
