-- Phase 1 Initial Migration: Reference Academic Branches (BIET Campus)
-- Matches frontend CAMPUS_BRANCHES in src/data/mockData.js

CREATE TABLE IF NOT EXISTS branches (
    code          VARCHAR(20)  PRIMARY KEY,
    name          VARCHAR(120) NOT NULL UNIQUE,
    label         VARCHAR(160) NOT NULL,
    display_order INTEGER      NOT NULL CHECK (display_order > 0),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

INSERT INTO branches (code, name, label, display_order) VALUES
    ('CS&E',       'Computer Science & Engineering',              'CS&E - Computer Science & Engineering',              1),
    ('IS&E',       'Information Science & Engineering',           'IS&E - Information Science & Engineering',           2),
    ('CS&DS',      'Computer Science & Data Science',             'CS&DS - Computer Science & Data Science',             3),
    ('AIML',       'Artificial Intelligence & Machine Learning',  'AIML - Artificial Intelligence & Machine Learning',  4),
    ('CS&BS',      'Computer Science & Business Systems',         'CS&BS - Computer Science & Business Systems',         5),
    ('CS&D',       'Computer Science & Design',                   'CS&D - Computer Science and Designing',              6),
    ('EC&E',       'Electronics & Communication Engineering',     'EC&E - Electronics & Communication Engineering',     7),
    ('EEE',        'Electrical & Electronics Engineering',        'EEE - Electrical & Electronics Engineering',        8),
    ('BT',         'Biotechnology',                               'BT - Biotechnology',                               9),
    ('Chemical',   'Chemical Engineering',                        'Chemical - Chemical Engineering',                        10),
    ('Civil',      'Civil Engineering',                           'Civil - Civil Engineering',                           11),
    ('Mechanical', 'Mechanical Engineering',                      'Mechanical - Mechanical Engineering',                      12),
    ('Textile',    'Textile Engineering',                         'Textile - Textile Engineering',                         13)
ON CONFLICT (code) DO NOTHING;
