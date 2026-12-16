# Vistara — Phase 0: Requirements Audit, Schema & API Specification

> **Phase:** Phase 0 (Requirements Audit and Backend Design)  
> **Target Stack:** Java 17 · Spring Boot 3 · Maven (`backend/`) · Spring Security (OAuth2 Resource Server) · Supabase Auth · Supabase PostgreSQL · Flyway · Supabase Realtime · Supabase Storage · Springdoc OpenAPI  
> **Source Alignment:** Reconciles [BACKEND_DEVELOPMENT_PLAN.md](./BACKEND_DEVELOPMENT_PLAN.md), [BACKEND_HANDOVER.md](./BACKEND_HANDOVER.md), the current local React + Vite workspace (`src/`), and confirmed developer decisions as of **2026-12-13**.

---

## 1. Feature Status & Plan Reconciliation

### 1.1 Confirmed Decisions Applied in This Specification
1. **Repository Layout:** Backend Maven project will reside in `backend/` inside `d:\Downloads-D\miniproject-phase2\vistara` alongside the existing frontend.
2. **Identity & Auth Split:** Supabase Auth owns passwords, registration, login, and JWT issuance. Spring Boot acts strictly as an **OAuth2 Resource Server** validating JWTs and loading authoritative Vistara roles/status from `app_users` in PostgreSQL. **No second custom JWT is issued.**
3. **Strict 4-Role Model:** `STUDENT`, `ALUMNI`, `COMMUNITY`, `ADMIN` only. Legacy `COORDINATOR` references are excluded from the backend and scheduled for removal during Phase 16 frontend integration.
4. **Community Account Isolation:** Community Dashboard management, membership application review, and `COMMUNITY` Home Feed posting are permitted **only when authenticated as the `COMMUNITY` account** (`ROLE_COMMUNITY`). Delegated `STUDENT` manager overrides (`managerIds`) in the current local frontend will be removed in Phase 16.
5. **Hackathon Applications:** Student hackathon registration/team-finder posts do **not** require Admin or Coordinator approval; creating a registration persists directly as an active listing (`ACTIVE`), editable/deletable by its submitting student owner.

### 1.2 Reconciliation Matrix (Current Local Frontend vs. Backend Target)

| Module / Feature | Current Local Frontend State | Backend Phase 0 Target | Notes / Action Needed |
|---|---|---|---|
| **Public Registration (`/register`)** | Offers `student`, `alumni`, `community`; discards `password`; no student `usn` input | Supabase Auth signup + `POST /api/v1/auth/register/{student\|alumni}` creating `app_users` + profile | Remove `community` option from `/register`; send `password` to Supabase Auth (Phase 16) |
| **Login (`/login`, `/admin/login`)** | `loginAsRole` bypasses member passwords & falls back to `DEFAULT_MEMBER_PROFILES`; `.env.local` exposes dev admin PBKDF2 hash | Supabase Auth `signInWithPassword` + `GET /api/v1/users/me` validating `app_users` status | Remove `DEFAULT_MEMBER_PROFILES` & `VITE_DEV_ADMIN_*` completely |
| **Student Profile & Edit** | `localStorage` + Base64 DataURL avatar/resume (5MB); certs & experiences embedded | `student_profiles`, `student_certificates`, `student_experiences` + Supabase Storage | Normalize certs/experiences; migrate files to Storage buckets |
| **Alumni Profile & Verification** | `localStorage`; `AlumniVerificationPanel` (`PENDING`/`APPROVED`/`REJECTED`) + `AlumniVerificationBadge` present locally; `role` seed collision | `alumni_profiles` with `verification_status` + `ADMIN` verify endpoints | Fix seed `role` vs `job_role` collision; keep postponed alumni mentorship/referral features out |
| **Admin User Management** | 4-role CRUD, role migration, suspend/reactivate, soft-delete, safety guards in `localStorage` | `/api/v1/admin/users/**` + immutable `audit_logs` | Enforce last-active-admin & self-protection server-side |
| **Admin Student Verification** | Single & bulk `VERIFIED`/`UNVERIFIED` with optional note | `/api/v1/admin/users/student-verifications/**` | Separate from login/account activation |
| **Admin Dashboard Placeholders** | `dashboard`, `direct-messages`, `notifications`, `content-reports`, `analytics`, `audit-logs` UI placeholders (`adminActivityLogs` populated in background) | Implement `audit_logs` API (`Phase 14`); defer placeholder UIs until explicitly scoped | Do **not** invent Admin Communities/Hackathons tabs |
| **Community Requests** | Student submits proposal + `communityEmail` + PBKDF2 password; Admin approves/rejects | `community_requests` + Supabase Auth Admin API identity provisioning + `ADMIN` approve/reject + `notifications` | Never store plaintext or duplicate PBKDF2 hashes in PostgreSQL |
| **Community Join & Membership** | Split bug: `joinCommunity` flips global `joined` boolean, increments `membersCount`, AND adds `joinRequests` item | Normalized `community_memberships` (`PENDING`, `APPROVED`, `REJECTED`); `COMMUNITY` account approves/rejects | Recompute/sync `membersCount` from `APPROVED` rows |
| **Community Dashboard (10 Sections)** | `localStorage` (`vistara-community-dashboard-v1`), accessible to `COMMUNITY` account AND student `managerIds` | Strict `ROLE_COMMUNITY`-owned endpoints scoped to `community_id` resolved from `app_users` | Replace Base64 resource uploads (2MB) with Supabase Storage |
| **Shared Home Feed & Announcements** | `CampusFeed.jsx`: `ADMIN_ANNOUNCEMENT`, `ALUMNI_POST`, `COMMUNITY_POST` + Projects/Q&A on Home; 3-tier pinning; audience/branch targeting | Unified `posts`, `post_audiences`, `post_branch_targets`, `post_attachments`, `post_pins`, `post_likes`, `post_comments` | Server-side audience & branch filtering before serialization; preserve original `author_id` on pin |
| **Peer Connections** | `vistara-peers-by-user` (`pending`, `incoming`, `connected`) | Normalized `user_connections` (`PENDING`, `CONNECTED`) + notifications | Enforce unique unordered pair; validate state transitions |
| **Projects Showcase** | `vistara-projects-v1` + `alumniSupport` (`Mentored by`, `Guided by`, `Funded by`) + Base64 screenshots/videos | `projects`, `project_members` / `project_alumni_supports`, `project_likes`, `project_attachments` | `ALUMNI` non-owners can add/change/leave support role |
| **Campus Q&A Forum** | Ephemeral `useState` (`QuestionsPage.jsx`); upvote deduped only in local `CampusFeed` state | Persistent `questions`, `question_tags`, `question_upvotes`, `question_answers` | Block `ALUMNI` from asking questions (`STUDENT` only); both can answer/upvote |
| **Hackathons & Team Finder** | Ephemeral `useState`; static hackathon list + student team applications with `visibility` (`public`, `connections`, `department`) + residual `coordinator` review buttons | Persistent `hackathons`, `hackathon_applications`, `hackathon_application_departments` | **No approval workflow** (applications default `ACTIVE`; remove `coordinator` accept/reject); keep `HackathonTeamMatcher.jsx` out of initial REST scope unless mounted |
| **Direct Messaging** | `vistara-messages-by-thread` (`localStorage`); no real-time; `clearThreadHistory` deletes for both users; `deleteMessage` unchecked | `conversations`, `conversation_participants` (with `cleared_at` per user), `messages` + Supabase Realtime | Enforce sender-only message delete & Realtime RLS policies |
| **Notifications** | `vistara-notifications-by-user-v1` + derived peer bell; role-filtered client-side | Persistent `notifications` generated by backend event service; role-safe emission | Enforce recipient scoping on creation & read/delete |

---

## 2. Role-Permission Matrix (`STUDENT`, `ALUMNI`, `COMMUNITY`, `ADMIN`)

Legend: **Allow** = Permitted by Spring Security + resource rule · **Owner** = Permitted only for own record · **Blocked** = HTTP `403 Forbidden` (or excluded from public/route flows).

| Capability / API Domain | `STUDENT` | `ALUMNI` | `COMMUNITY` | `ADMIN` | Backend Authorization Rule |
|---|---|---|---|---|---|
| Public Self-Registration | Allow | Allow | Blocked | Blocked | Only `/register/student` and `/register/alumni` exist |
| Common Login (`/login` via Supabase Auth) | Allow | Allow | Allow | Blocked (`403` / `/admin/login` UI) | Reject `SUSPENDED` or `deleted_at IS NOT NULL` (`403`) |
| Admin Portal Login (`/admin/login` via Supabase Auth) | Blocked | Blocked | Blocked | Allow | Backend validates `role == ADMIN` and active status |
| Read Own Session Profile (`GET /users/me`) | Allow | Allow | Allow | Allow | Derived strictly from JWT `sub` -> `app_users` |
| Edit Own Student Profile / Certs / Exp / Resume / Teammate Search | Owner | Blocked | Blocked | Blocked | `ROLE_STUDENT` + `userId == principal.id` |
| Edit Own Alumni Profile | Blocked | Owner | Blocked | Blocked | `ROLE_ALUMNI` + `userId == principal.id` |
| Browse Student & Alumni Directories + View Profiles | Allow | Allow | Detail profiles only *(list optional)* | Blocked *(uses Admin User Mgmt)* | Directories exclude `SUSPENDED` & soft-deleted accounts |
| Manage Peer Connections (`PENDING` / `CONNECTED`) | Allow | Allow | Blocked | Blocked | Only `STUDENT` & `ALUMNI` participate in peer graph |
| Browse Approved Communities & View Details | Allow | Blocked | Blocked | Blocked | Per frontend/plan route rules (`ALUMNI` excluded) |
| Apply to Join Community / Cancel / Leave (`community_memberships`) | Allow | Blocked | Blocked | Blocked | `STUDENT` only; approval required before `APPROVED` |
| Submit Community Creation Request (`POST /community-requests`) | Allow | Blocked | Blocked | Blocked | Requester pulled from JWT `principal.id`; separate `communityEmail` |
| Access Community Dashboard & Review Join Applications | Blocked | Blocked | **Owner Community Only** | Blocked | **`ROLE_COMMUNITY` only** (matched `community.account_user_id == principal.id`) |
| Create/Edit/Delete/Pin **Official Announcements** (`ADMIN_ANNOUNCEMENT`) | Blocked | Blocked | Blocked | Allow | `ROLE_ADMIN` only; supports audience & branch targets |
| Create/Edit/Delete/Pin **Alumni Posts** (`ALUMNI_POST`) | Blocked | Owner *(pin own)* | Blocked | Delete / Pin-Unpin any | `ADMIN` cannot edit Alumni post content; pinning preserves `author_id` |
| Create/Edit/Delete/Pin **Community Posts** (`COMMUNITY_POST`) | Blocked | Blocked | **Owner Community Only** *(pin own)* | Delete / Pin-Unpin any | **`ROLE_COMMUNITY` only** for create/edit; `ADMIN` cannot edit content |
| View Shared Home Feed | Targeted (`STUDENTS`/`BOTH` + branch) | Targeted (`ALUMNI`/`BOTH` + branch) | General (`BOTH` + `ALL` branches) | All posts & announcements | Filtered server-side before returning DTOs |
| Like Alumni/Community Posts & Comment on Alumni Posts | Allow *(like/comment; delete own comment)* | Allow *(like/comment; delete own or on own post)* | Allow *(like/comment; delete own comment)* | Delete any comment | Ownership & post-author comment moderation enforced |
| Projects (Create / Edit / Delete / Like) | Owner *(create/edit/delete own; like any)* | Owner *(create/edit/delete own; like any)* | Blocked | Blocked | `ROLE_STUDENT` or `ROLE_ALUMNI` |
| Project Alumni Support (`Mentored by`/`Guided by`/`Funded by`) | Blocked | Allow *(non-owner)* | Blocked | Blocked | `ROLE_ALUMNI` where `project.owner_id != principal.id` |
| Campus Q&A — Ask Question | Allow | Blocked | Blocked | Blocked | `ROLE_STUDENT` only |
| Campus Q&A — Upvote & Post Answer | Allow | Allow | Blocked | Blocked | Unique `(question_id, user_id)` upvote |
| Hackathons — Browse & Submit/Edit/Delete Team Application | Allow *(Owner edit/delete)* | Blocked | Blocked | Blocked | `ROLE_STUDENT` only; **no approval required** |
| Direct Messaging (Conversations & Realtime) | Allow *(w/ Student & Alumni)* | Allow *(w/ Student & Alumni)* | Blocked | Blocked | Strictly participant-checked in REST & Realtime RLS |
| Notifications (List / Mark Read / Delete) | Owner | Owner | Owner *(community-scoped)* | Blocked *(placeholder UI)* | Owner-only `recipient_user_id == principal.id` |
| Admin User Mgmt, Student & Alumni Verification, Community Requests, Audit Logs | Blocked | Blocked | Blocked | Allow | `ROLE_ADMIN` + self-modification/last-admin guards |

---

## 3. Domain Entity Inventory & Relationships

### 3.1 Identity, Branches & Profiles
1. **`branches`** (Reference table — seeded with 13 BIET departments):
   - `code` (`PK`, e.g. `CS&E`, `AIML`), `name` (`UNIQUE`, e.g. `Computer Science & Engineering`), `label`, `display_order`.
2. **`app_users`** (Core Vistara identity linked 1:1 to Supabase `auth.users`):
   - `id` (`UUID PK`), `supabase_user_id` (`UUID UNIQUE NOT NULL`), `email` (`VARCHAR UNIQUE NOT NULL`), `full_name` (`VARCHAR NOT NULL`), `role` (`ENUM: STUDENT, ALUMNI, COMMUNITY, ADMIN`), `account_status` (`ENUM: ACTIVE, SUSPENDED`), `avatar_url`, `suspended_reason`, `suspended_at`, `suspended_by` (`FK -> app_users`), `deleted_at`, `deleted_by` (`FK -> app_users`), `deletion_reason`, `utm_source`, `utm_medium`, `utm_campaign`, `created_at`, `updated_at`.
3. **`student_profiles`** (1:1 with `app_users` where `role = STUDENT`):
   - `user_id` (`PK/FK -> app_users`), `usn` (`VARCHAR UNIQUE NULL`), `branch_code` (`FK -> branches`), `academic_year` (`VARCHAR`, e.g. `4th Year B.E`), `graduation_year` (`INTEGER`), `bio`, `skills` (`TEXT[]`), `interests` (`TEXT[]`), `linkedin_url`, `github_url`, `portfolio_url`, `resume_storage_path`, `resume_url`, `resume_file_name`, `resume_size_bytes`, `looking_for_team` (`BOOLEAN`), `preferred_track`, `teammate_deadline` (`DATE`), `teammate_note`, `teammate_visibility` (`ENUM: PUBLIC, CONNECTIONS, DEPARTMENT`), `teammate_branches` (`TEXT[]` or child table), `verification_status` (`ENUM: UNVERIFIED, VERIFIED`), `verified_at`, `verified_by` (`FK -> app_users`), `verification_reason`, `updated_at`.
   - Child tables (1:N):
     - **`student_certificates`**: `id` (`UUID PK`), `student_user_id` (`FK`), `title`, `issuer`, `credential_url`, `issue_date`, `created_at`.
     - **`student_experiences`**: `id` (`UUID PK`), `student_user_id` (`FK`), `role_title`, `company`, `duration_label`, `description`, `created_at`.
4. **`alumni_profiles`** (1:1 with `app_users` where `role = ALUMNI`):
   - `user_id` (`PK/FK -> app_users`), `usn`, `branch_code` (`FK -> branches`), `graduation_year` (`INTEGER NOT NULL`), `company` (`VARCHAR NOT NULL`), `job_role` (`VARCHAR NOT NULL`), `location`, `bio`, `skills` (`TEXT[]`), `mentorship_topics` (`TEXT[]`), `linkedin_url`, `github_url`, `portfolio_url`, `verification_status` (`ENUM: PENDING, APPROVED, REJECTED`), `verification_note`, `submitted_at`, `verified_at`, `verified_by` (`FK -> app_users`), `verification_reason`, `updated_at`.

### 3.2 Communities, Requests & Dashboard Operations
5. **`community_requests`** (N:1 from requester `app_users`):
   - `id` (`UUID PK`), `requester_user_id` (`FK -> app_users NOT NULL`), `community_name` (`VARCHAR NOT NULL`), `category` (`VARCHAR NOT NULL`), `description` (`TEXT NOT NULL`), `purpose` (`TEXT NOT NULL`), `proposed_activities` (`TEXT NOT NULL`), `logo_url`, `location`, `meeting_schedule`, `community_email` (`VARCHAR NOT NULL`), `pending_supabase_user_id` (`UUID NULL`), `status` (`ENUM: PENDING, APPROVED, REJECTED`), `submitted_at`, `reviewed_at`, `reviewed_by` (`FK -> app_users`), `rejection_reason`, `approved_community_id` (`FK -> communities NULL`).
   - *Rule:* Partial unique index on `LOWER(community_email)` where `status <> 'REJECTED'`. **Never store password or hash here.**
6. **`communities`** (1:1 with `app_users` where `role = COMMUNITY`):
   - `id` (`UUID PK`), `account_user_id` (`UUID UNIQUE FK -> app_users NOT NULL`), `request_id` (`UUID UNIQUE FK -> community_requests NULL`), `name` (`VARCHAR NOT NULL`), `category`, `branch_code` (`FK -> branches NULL`), `logo_url`, `banner_url`, `description`, `purpose`, `proposed_activities`, `lead_name`, `head_student_user_id` (`FK -> app_users NULL` — historical default Community Head reference only, **no student login privilege**), `location`, `meeting_schedule`, `tags` (`TEXT[]`), `created_at`, `updated_at`.
7. **`community_memberships`** (M:N between `communities` and `app_users` `STUDENT`):
   - `id` (`UUID PK`), `community_id` (`FK -> communities`), `student_user_id` (`FK -> app_users`), `member_role` (`VARCHAR DEFAULT 'Member'`), `responsibility`, `member_status` (`ENUM: ACTIVE, INACTIVE`), `application_status` (`ENUM: PENDING, APPROVED, REJECTED`), `application_message`, `engagement_score` (`INTEGER DEFAULT 0`), `requested_at`, `reviewed_at`, `reviewed_by_user_id` (`FK -> app_users`), `joined_at`.
   - *Constraint:* `UNIQUE (community_id, student_user_id)`.
8. **Community Operational Tables** (All scoped by `community_id FK -> communities`):
   - **`community_internal_announcements`**: `id`, `community_id`, `feed_post_id` (`FK -> posts NULL`), `title`, `content`, `audience`, `status` (`PUBLISHED`, `SCHEDULED`, `DRAFT`), `scheduled_for`, `pinned` (`BOOLEAN`), `views_count`, `created_at`, `updated_at`.
   - **`community_events`**: `id`, `community_id`, `title`, `event_date`, `event_time`, `venue`, `capacity`, `description`, `status` (`UPCOMING`, `COMPLETED`, `DRAFT`), `created_at`, `updated_at`.
   - **`community_event_registrations`**: `id`, `event_id` (`FK -> community_events`), `student_user_id` (`FK -> app_users NULL`), `member_name`, `member_email`, `attendance_status` (`REGISTERED`, `CHECKED_IN`, `ABSENT`), `created_at`.
   - **`community_tasks`**: `id`, `community_id`, `title`, `assignee_name`, `assignee_user_id` (`FK NULL`), `priority` (`HIGH`, `MEDIUM`, `LOW`), `deadline`, `status` (`PENDING`, `IN_PROGRESS`, `COMPLETED`), `notes`, `created_at`, `updated_at`.
   - **`community_discussions`**: `id`, `community_id`, `author_user_id` (`FK NULL`), `author_name`, `author_role_label`, `discussion_type` (`QUERY`, `SUGGESTION`, `FEEDBACK`), `subject`, `message`, `status` (`OPEN`, `IN_REVIEW`, `RESOLVED`), `reply`, `created_at`, `updated_at`.
   - **`community_resources`**: `id`, `community_id`, `title`, `category`, `file_name`, `file_size_label`, `size_bytes`, `storage_path`, `external_url`, `uploaded_by_name`, `description`, `uploaded_at`.
   - **`community_meetings`**: `id`, `community_id`, `title`, `meeting_date`, `meeting_time`, `location`, `status` (`SCHEDULED`, `COMPLETED`), `attendees_count`, `agenda` (`TEXT[]`), `minutes`, `decisions` (`TEXT[]`), `created_at`, `updated_at`.
   - **`community_activity_logs`**: `id`, `community_id`, `category`, `action`, `detail`, `actor_name`, `actor_user_id` (`FK`), `created_at`.

### 3.3 Shared Home Feed & Announcements
9. **`posts`**:
   - `id` (`UUID PK`), `post_type` (`ENUM: ADMIN_ANNOUNCEMENT, ALUMNI_POST, COMMUNITY_POST`), `author_user_id` (`FK -> app_users NOT NULL`), `community_id` (`FK -> communities NULL` — set for `COMMUNITY_POST`), `title` (`VARCHAR NOT NULL`), `content` (`TEXT NOT NULL`), `category`, `tags` (`TEXT[]`), `schedule_label`, `link_url`, `status` (`ENUM: PUBLISHED, DELETED`), `created_at`, `updated_at`.
10. **`post_audiences`** (1:1 for `ADMIN_ANNOUNCEMENT`):
    - `post_id` (`PK/FK -> posts`), `target_audience` (`ENUM: STUDENTS, ALUMNI, BOTH`), `all_branches` (`BOOLEAN NOT NULL DEFAULT TRUE`).
11. **`post_branch_targets`** (1:N when `all_branches = FALSE`):
    - `post_id` (`FK -> posts`), `branch_code` (`FK -> branches`), `PK (post_id, branch_code)`.
12. **`post_attachments`** (1:N for photos, videos, documents):
    - `id` (`UUID PK`), `post_id` (`FK -> posts`), `attachment_type` (`ENUM: PHOTO, VIDEO, FILE`), `file_name`, `mime_type`, `size_bytes`, `storage_path`, `public_or_signed_url`, `created_at`.
13. **`post_pins`** (0..1 per post — keeps original `posts.author_user_id` immutable):
    - `post_id` (`PK/FK -> posts`), `pinned_by_user_id` (`FK -> app_users NOT NULL`), `pinned_at` (`TIMESTAMPTZ NOT NULL`).
14. **`post_likes`** (`PK (post_id, user_id)`): `post_id`, `user_id`, `created_at`.
15. **`post_comments`**: `id` (`UUID PK`), `post_id` (`FK -> posts`), `author_user_id` (`FK -> app_users`), `body` (`TEXT NOT NULL`), `created_at`.

### 3.4 Connections, Projects, Q&A, Hackathons
16. **`user_connections`**:
    - `id` (`UUID PK`), `requester_user_id` (`FK -> app_users`), `recipient_user_id` (`FK -> app_users`), `status` (`ENUM: PENDING, CONNECTED`), `created_at`, `updated_at`.
    - *Constraint:* Unique unordered index on `(LEAST(requester_user_id, recipient_user_id), GREATEST(requester_user_id, recipient_user_id))` + `CHECK (requester_user_id <> recipient_user_id)`.
17. **`projects`**:
    - `id` (`UUID PK`), `owner_user_id` (`FK -> app_users NOT NULL`), `title`, `domain`, `thumbnail_url`, `video_url`, `summary`, `description`, `tech_stack` (`TEXT[]`), `team_members` (`TEXT[]`), `github_url`, `deployment_url`, `created_at`, `updated_at`.
    - **`project_alumni_supports`**: `id`, `project_id`, `alumni_user_id`, `support_role` (`MENTORED_BY`, `GUIDED_BY`, `FUNDED_BY`), `joined_at`, `UNIQUE (project_id, alumni_user_id)`.
    - **`project_likes`**: `PK (project_id, user_id)`, `created_at`.
18. **`questions`**, **`question_upvotes`**, **`question_answers`**:
    - `questions`: `id`, `author_user_id` (`FK -> app_users`), `title`, `body`, `tag`, `created_at`, `updated_at`.
    - `question_upvotes`: `PK (question_id, user_id)`, `created_at`.
    - `question_answers`: `id`, `question_id`, `author_user_id`, `body`, `created_at`.
19. **`hackathons`**, **`hackathon_applications`**, **`hackathon_application_branches`**:
    - `hackathons`: `id`, `title`, `banner_url`, `event_date_label`, `mode`, `location`, `prize_pool`, `tracks` (`TEXT[]`), `eligibility`, `registration_deadline`, `schedule_json` (`JSONB`), `sponsors_json` (`JSONB`), `description`, `created_at`.
    - `hackathon_applications`: `id`, `hackathon_id` (`FK -> hackathons NULL`), `hackathon_title`, `hackathon_url`, `submitted_by_user_id` (`FK -> app_users NOT NULL`), `team_name`, `lead_name`, `lead_email`, `track`, `domain`, `project_type`, `member_count`, `pitch`, `team_finder_deadline`, `other_info`, `visibility` (`ENUM: PUBLIC, CONNECTIONS, DEPARTMENT`), `created_at`, `updated_at`. *(No `status` approval gate required per confirmed decision #3.)*
    - `hackathon_application_branches`: `PK (application_id, branch_code)`.

### 3.5 Messaging, Notifications, Storage Metadata & Audit
20. **`conversations`**, **`conversation_participants`**, **`messages`**:
    - `conversations`: `id` (`UUID PK`), `thread_key` (`VARCHAR UNIQUE NOT NULL`), `created_at`, `last_message_at`.
    - `conversation_participants`: `PK (conversation_id, user_id)`, `cleared_before_at` (`TIMESTAMPTZ NULL`), `joined_at`. *(Fixes bilateral delete bug cleanly!)*
    - `messages`: `id` (`UUID PK`), `conversation_id` (`FK -> conversations`), `sender_user_id` (`FK -> app_users`), `body` (`TEXT NOT NULL`), `deleted_at` (`TIMESTAMPTZ NULL`), `created_at`.
21. **`notifications`**:
    - `id` (`UUID PK`), `recipient_user_id` (`FK -> app_users NOT NULL`), `notification_type` (`VARCHAR NOT NULL`), `title`, `description`, `actor_user_id` (`FK -> app_users NULL`), `community_id` (`FK -> communities NULL`), `target_url`, `is_read` (`BOOLEAN NOT NULL DEFAULT FALSE`), `created_at`.
22. **`audit_logs`** (Admin tamper-evident ledger):
    - `id` (`UUID PK`), `action_type` (`VARCHAR NOT NULL`), `admin_user_id` (`FK -> app_users NOT NULL`), `target_entity_type`, `target_id`, `target_email`, `target_role`, `reason`, `details_json` (`JSONB`), `created_at`.
23. **`media_assets`** (Supabase Storage tracking):
    - `id` (`UUID PK`), `owner_user_id` (`FK -> app_users`), `bucket_name`, `storage_path` (`UNIQUE`), `original_file_name`, `mime_type`, `size_bytes`, `is_public` (`BOOLEAN`), `created_at`.

---

## 4. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    APP_USERS ||--o| STUDENT_PROFILES : "has student profile"
    APP_USERS ||--o| ALUMNI_PROFILES : "has alumni profile"
    APP_USERS ||--o| COMMUNITIES : "authenticates community account"
    BRANCHES ||--o{ STUDENT_PROFILES : "classifies"
    BRANCHES ||--o{ ALUMNI_PROFILES : "classifies"

    STUDENT_PROFILES ||--o{ STUDENT_CERTIFICATES : "owns"
    STUDENT_PROFILES ||--o{ STUDENT_EXPERIENCES : "owns"

    APP_USERS ||--o{ COMMUNITY_REQUESTS : "submits request"
    COMMUNITY_REQUESTS ||--o| COMMUNITIES : "provisions on approval"
    COMMUNITIES ||--o{ COMMUNITY_MEMBERSHIPS : "enrolls students"
    APP_USERS ||--o{ COMMUNITY_MEMBERSHIPS : "applies / joins"

    COMMUNITIES ||--o{ COMMUNITY_EVENTS : "hosts"
    COMMUNITY_EVENTS ||--o{ COMMUNITY_EVENT_REGISTRATIONS : "tracks"
    COMMUNITIES ||--o{ COMMUNITY_TASKS : "assigns"
    COMMUNITIES ||--o{ COMMUNITY_DISCUSSIONS : "collects"
    COMMUNITIES ||--o{ COMMUNITY_RESOURCES : "stores"
    COMMUNITIES ||--o{ COMMUNITY_MEETINGS : "logs"

    APP_USERS ||--o{ POSTS : "authors"
    COMMUNITIES ||--o{ POSTS : "publishes community post"
    POSTS ||--o| POST_AUDIENCES : "targets roles"
    POST_AUDIENCES ||--o{ POST_BRANCH_TARGETS : "targets branches"
    POSTS ||--o{ POST_ATTACHMENTS : "attaches"
    POSTS ||--o| POST_PINS : "pinned via"
    POSTS ||--o{ POST_LIKES : "liked by"
    POSTS ||--o{ POST_COMMENTS : "commented by"

    APP_USERS ||--o{ USER_CONNECTIONS : "connects"
    APP_USERS ||--o{ PROJECTS : "owns"
    PROJECTS ||--o{ PROJECT_ALUMNI_SUPPORTS : "supported by alumni"
    PROJECTS ||--o{ PROJECT_LIKES : "liked by"

    APP_USERS ||--o{ QUESTIONS : "asks"
    QUESTIONS ||--o{ QUESTION_ANSWERS : "receives"
    QUESTIONS ||--o{ QUESTION_UPVOTES : "upvoted by"

    HACKATHONS ||--o{ HACKATHON_APPLICATIONS : "has team entries"
    APP_USERS ||--o{ HACKATHON_APPLICATIONS : "submits"

    CONVERSATIONS ||--o{ CONVERSATION_PARTICIPANTS : "includes"
    CONVERSATIONS ||--o{ MESSAGES : "contains"
    APP_USERS ||--o{ MESSAGES : "sends"
    APP_USERS ||--o{ NOTIFICATIONS : "receives"
    APP_USERS ||--o{ AUDIT_LOGS : "records admin actions"
```

---

## 5. Key Workflow & State Transition Diagrams

### 5.1 Community Request & Dedicated Identity Lifecycle
```mermaid
stateDiagram-v2
    [*] --> PENDING : Student submits CommunityRequest + communityEmail + password
    note right of PENDING
      Supabase Auth user created DISABLED/banned
      OR pending credential held via Admin API.
      Cannot access Vistara APIs (403).
    end note
    PENDING --> APPROVED : Admin approves (not self)
    PENDING --> REJECTED : Admin rejects with reason (>=5 chars)
    APPROVED --> [*] : Community app_user + Community active; Student notified; Community logs in via /login
    REJECTED --> [*] : Pending auth user deleted/banned; Student notified with reason
```

### 5.2 Community Membership Application Lifecycle
```mermaid
stateDiagram-v2
    [*] --> PENDING : Student clicks Apply / Join Community
    PENDING --> APPROVED : COMMUNITY account approves -> counts in membersCount
    PENDING --> REJECTED : COMMUNITY account rejects -> Student notified
    PENDING --> [*] : Student cancels pending request
    APPROVED --> [*] : Student leaves OR Community removes member
```

### 5.3 Official Announcement & Shared Feed Visibility Flow
```mermaid
flowchart LR
    A[Authenticated User requests GET /api/v1/posts] --> B{User Role from app_users}
    B -->|ADMIN| C[Return all published announcements & posts]
    B -->|STUDENT| D[Announcements: target_audience IN STUDENTS, BOTH AND user branch matches]
    B -->|ALUMNI| E[Announcements: target_audience IN ALUMNI, BOTH AND user branch matches]
    B -->|COMMUNITY| F[Announcements: target_audience == BOTH AND all_branches == TRUE]
    D & E & F --> G[Sort: Tier 0 Pinned ADMIN_ANNOUNCEMENT -> Tier 1 Other Pinned -> Tier 2 Unpinned DESC]
```

---

## 6. Initial PostgreSQL Schema & Flyway Migration Plan

Migrations live in `backend/src/main/resources/db/migration/`:

| Migration | Scope & Tables | Key Constraints / Indexes |
|---|---|---|
| **`V1__reference_and_identity.sql`** | `branches`, `app_users`, `student_profiles`, `student_certificates`, `student_experiences`, `alumni_profiles` | Seed 13 `branches`; `UNIQUE(supabase_user_id)` & `UNIQUE(LOWER(email))` on `app_users`; `UNIQUE(usn)` where `usn IS NOT NULL`; role & status `CHECK` constraints |
| **`V2__communities_and_workflows.sql`** | `community_requests`, `communities`, `community_memberships`, `community_internal_announcements`, `community_events`, `community_event_registrations`, `community_tasks`, `community_discussions`, `community_resources`, `community_meetings`, `community_activity_logs` | Partial unique index `community_requests(LOWER(community_email)) WHERE status <> 'REJECTED'`; `UNIQUE(account_user_id)` on `communities`; `UNIQUE(community_id, student_user_id)` on `community_memberships` |
| **`V3__feed_and_targeting.sql`** | `posts`, `post_audiences`, `post_branch_targets`, `post_attachments`, `post_pins`, `post_likes`, `post_comments` | Indexes on `(post_type, status, created_at DESC)`, `post_pins(pinned_at DESC)`, `post_audiences(target_audience, all_branches)` |
| **`V4__collaboration_modules.sql`** | `user_connections`, `projects`, `project_alumni_supports`, `project_likes`, `questions`, `question_upvotes`, `question_answers`, `hackathons`, `hackathon_applications`, `hackathon_application_branches` | Unordered unique pair index on `user_connections`; `UNIQUE(project_id, alumni_user_id)` on supports; seed initial public hackathon catalog if desired via reference/admin script |
| **`V5__messaging_notifications_audit.sql`** | `conversations`, `conversation_participants`, `messages`, `notifications`, `audit_logs`, `media_assets` | `UNIQUE(thread_key)` on `conversations`; index `messages(conversation_id, created_at ASC)`; index `notifications(recipient_user_id, is_read, created_at DESC)`; `audit_logs(created_at DESC)` |
| **`V6__supabase_realtime_and_rls.sql`** | Enable RLS on `conversations`, `conversation_participants`, `messages` + Supabase Realtime publication for `messages` | RLS `SELECT` policy checking `auth.uid() = au.supabase_user_id` joined through `conversation_participants` so non-participants cannot subscribe over Realtime |

---

## 7. v1 REST API Endpoint Inventory & DTO Contract

### 7.1 Standard Error & Pagination Envelopes
Every validation/domain error returns structured JSON via `@RestControllerAdvice`:
```json
{
  "timestamp": "2026-12-13T09:30:00Z",
  "status": 400,
  "error": "VALIDATION_ERROR",
  "message": "One or more fields failed validation.",
  "path": "/api/v1/profiles/student/me",
  "fieldErrors": {
    "usn": "Enter a valid USN (5-20 alphanumeric characters).",
    "bio": "Bio must be at least 15 characters."
  }
}
```
Paginated endpoints accept `page` (`0`), `size` (`20`, max `100`), `sort`, and return Spring `Page`-shaped metadata (`content`, `page`, `size`, `totalElements`, `totalPages`).

### 7.2 Endpoint Inventory by Domain

#### A. Auth & Current Session (`/api/v1/auth`, `/api/v1/users`)
| Method & Path | Access | Purpose & Key DTO Fields |
|---|---|---|
| `POST /api/v1/auth/register/student` | Public *(valid Supabase JWT OR backend-assisted signup)* | Creates `app_users(STUDENT)` + `student_profiles(UNVERIFIED)`. Req: `{ fullName, email, branchCode, graduationYear, academicYear, usn?, utm? }` |
| `POST /api/v1/auth/register/alumni` | Public *(valid Supabase JWT OR backend-assisted signup)* | Creates `app_users(ALUMNI)` + `alumni_profiles(PENDING)`. Req: `{ fullName, email, branchCode, graduationYear, company, jobRole, usn?, linkedinUrl?, verificationNote?, utm? }` |
| `GET /api/v1/meta/branches` | Public | Returns the 13 BIET branches (`code`, `name`, `label`) |
| `GET /api/v1/users/me` | Authenticated (All 4 active roles) | Returns authoritative `CurrentUserResponse` (role, status, verification, profile summary, or `communityId` for `COMMUNITY`) |
| `GET /api/v1/users/students` | `STUDENT`, `ALUMNI` | Search/filter active students (`search`, `branchCode`, `year`, `verificationStatus`, `lookingForTeam`) |
| `GET /api/v1/users/alumni` | `STUDENT`, `ALUMNI` | Search/filter active alumni (`search`, `branchCode`, `graduationYear`, `verificationStatus`) |
| `GET /api/v1/users/students/{id}` | `STUDENT`, `ALUMNI`, `COMMUNITY` | Student public detail view (respects `teammateVisibility`: `PUBLIC`, `CONNECTIONS`, `DEPARTMENT`) |
| `GET /api/v1/users/alumni/{id}` | `STUDENT`, `ALUMNI`, `COMMUNITY` | Alumni public detail view |

#### B. Profiles (`/api/v1/profiles`)
| Method & Path | Access | Purpose |
|---|---|---|
| `PUT /api/v1/profiles/student/me` | `STUDENT` | Updates bio, USN, branch, year, skills, interests, LinkedIn/GitHub/Portfolio, avatar, teammate search fields |
| `POST /api/v1/profiles/student/me/certificates` / `DELETE .../{certId}` | `STUDENT` | Add / remove certificate |
| `POST /api/v1/profiles/student/me/experiences` / `DELETE .../{expId}` | `STUDENT` | Add / remove experience |
| `PUT /api/v1/profiles/alumni/me` | `ALUMNI` | Updates mandatory `jobRole`, `company`, location, branch, graduationYear, skills, `mentorshipTopics`, links, bio, avatar |

#### C. Admin Governance & Verification (`/api/v1/admin/**` — Strictly `ROLE_ADMIN`)
| Method & Path | Purpose |
|---|---|
| `GET /api/v1/admin/users` / `GET .../{id}` | Paginated 4-role directory + stats summary + detail (`search`, `role`, `branchCode`, `status`, `sort`) |
| `POST /api/v1/admin/users` / `PUT .../{id}` | Create or update user (including role migration across profile tables) |
| `PATCH /api/v1/admin/users/{id}/status` | Suspend / Reactivate with `reason` (enforces self & last-active-admin protection) |
| `DELETE /api/v1/admin/users/{id}` | Soft delete (`deleted_at` + `deletion_reason`, enforces admin safety guards) |
| `GET /api/v1/admin/student-verifications` | Filtered student verification list + KPI stats |
| `PATCH /api/v1/admin/student-verifications/{userId}` | Mark `VERIFIED` or `UNVERIFIED` with optional `reason` |
| `POST /api/v1/admin/student-verifications/bulk` | Bulk Verify / Unverify `{ userIds, verificationStatus, reason }` |
| `GET /api/v1/admin/alumni-verifications` | Filtered alumni verification queue (`PENDING`, `APPROVED`, `REJECTED`) + KPI stats |
| `PATCH /api/v1/admin/alumni-verifications/{userId}` | `APPROVE` or `REJECT` alumni profile with reason |
| `GET /api/v1/admin/community-requests` / `GET .../{id}` | Filtered community proposals (`PENDING`, `APPROVED`, `REJECTED`) |
| `POST /api/v1/admin/community-requests/{id}/approve` | Approves request, activates Supabase Auth community user, creates `communities`, notifies requester, writes `audit_logs` |
| `POST /api/v1/admin/community-requests/{id}/reject` | Rejects with required reason (`>=5` chars), disables/cleans pending identity, notifies requester, writes `audit_logs` |
| `GET /api/v1/admin/audit-logs` | Paginated `audit_logs` view (Phase 14) |

#### D. Community Requests, Discovery, Memberships & Dashboard
| Method & Path | Access | Purpose |
|---|---|---|
| `POST /api/v1/community-requests` | `STUDENT` | Submits community proposal + `communityEmail` + `password` |
| `GET /api/v1/community-requests/mine` | `STUDENT` | View own submitted community requests & statuses |
| `GET /api/v1/communities` / `GET .../{id}` | `STUDENT` *(detail also `COMMUNITY`)* | Discover communities, member counts, and current student's membership status (`NONE`, `PENDING`, `APPROVED`, `REJECTED`) |
| `POST /api/v1/communities/{id}/memberships` | `STUDENT` | Submit pending join application (`message`) |
| `DELETE /api/v1/communities/{id}/memberships/me` | `STUDENT` | Cancel pending request or leave approved community |
| `GET /api/v1/community/dashboard` | `COMMUNITY` | Full 10-section dashboard aggregate for authenticated community |
| `PUT /api/v1/community/profile` | `COMMUNITY` | Update community profile info (`name`, `category`, `location`, `meetingSchedule`, `description`) |
| `GET/PATCH /api/v1/community/memberships/requests` & `.../{reqId}/{approve\|reject}` | `COMMUNITY` | Review pending join requests |
| `POST/PUT/DELETE /api/v1/community/members/**` | `COMMUNITY` | Manage member roster roles/status |
| `POST/PUT/DELETE /api/v1/community/events/**` & `.../registrations/**` | `COMMUNITY` | Manage events & check-in attendance |
| `POST/PUT/PATCH/DELETE /api/v1/community/tasks/**` | `COMMUNITY` | Task CRUD & status updates |
| `GET/POST/PATCH /api/v1/community/discussions/**` | `COMMUNITY` / `STUDENT` *(post query/reply)* | Community discussions |
| `POST/DELETE /api/v1/community/resources/**` | `COMMUNITY` | Resource metadata & Storage links |
| `POST/PUT/DELETE /api/v1/community/meetings/**` | `COMMUNITY` | Meetings, agenda, minutes, decisions |
| `POST/PUT/DELETE /api/v1/community/internal-announcements/**` | `COMMUNITY` | Draft / Scheduled / Published internal notices |

#### E. Shared Home Feed & Announcements (`/api/v1/posts`)
| Method & Path | Access | Purpose |
|---|---|---|
| `GET /api/v1/posts` | `STUDENT`, `ALUMNI`, `COMMUNITY`, `ADMIN` | Role- and branch-filtered shared feed (`postType`, `search`, `page`, `size`), sorted by Pin Tier -> `createdAt DESC` |
| `POST /api/v1/posts/announcements` | `ADMIN` | Create Official Announcement (`targetAudience`, `targetBranches`, media attachments, optional `isPinned`) |
| `POST /api/v1/posts/alumni` | `ALUMNI` | Create Alumni post (`tags`, `category`, `schedule`, `linkUrl`, attachments, optional `isPinned`) |
| `POST /api/v1/posts/community` | `COMMUNITY` | Create Community update post (scoped to authenticated community) |
| `PUT /api/v1/posts/{id}` | Owner by `postType` | Edit own post (`ADMIN` edits announcements; `ALUMNI` edits own; `COMMUNITY` edits own) |
| `DELETE /api/v1/posts/{id}` | Owner OR `ADMIN` | Soft-delete post; Admin moderation logs to `audit_logs` |
| `PATCH /api/v1/posts/{id}/pin` | `ADMIN` *(any)* OR `ALUMNI`/`COMMUNITY` *(own)* | Toggle pin (`post_pins`); preserves original `author_user_id` |
| `POST /api/v1/posts/{id}/like` | `STUDENT`, `ALUMNI`, `COMMUNITY` | Toggle like on `ALUMNI_POST` or `COMMUNITY_POST` |
| `POST /api/v1/posts/{id}/comments` / `DELETE .../comments/{commentId}` | `STUDENT`, `ALUMNI`, `COMMUNITY`, `ADMIN` | Comment on `ALUMNI_POST`; delete permitted for `ADMIN`, comment author, or post author |

#### F. Connections, Projects, Q&A, Hackathons, Messaging, Notifications & Storage
| Domain & Base Path | Endpoints & Roles |
|---|---|
| **Connections** `/api/v1/connections` | `GET /` (`STUDENT`/`ALUMNI`), `POST /requests/{targetUserId}`, `POST /requests/{id}/accept`, `DELETE /requests/{id}` (decline/cancel/remove) |
| **Projects** `/api/v1/projects` | `GET /`, `GET /{id}`, `POST /` (`STUDENT`/`ALUMNI`), `PUT /{id}` (Owner), `DELETE /{id}` (Owner), `POST /{id}/like`, `PUT /{id}/alumni-support` / `DELETE /{id}/alumni-support` (`ALUMNI` non-owner) |
| **Questions** `/api/v1/questions` | `GET /`, `POST /` (`STUDENT` only), `POST /{id}/upvote` (`STUDENT`/`ALUMNI`), `POST /{id}/answers` (`STUDENT`/`ALUMNI`) |
| **Hackathons** `/api/v1/hackathons` | `GET /`, `GET /{id}`, `GET /applications` (visibility-filtered `PUBLIC`/`CONNECTIONS`/`DEPARTMENT`), `POST /applications` (`STUDENT`), `DELETE /applications/{appId}` (Owner) |
| **Messaging** `/api/v1/conversations` | `GET /` (`STUDENT`/`ALUMNI`), `POST /with/{peerUserId}` (get-or-create 1:1 thread), `GET /{id}/messages`, `POST /{id}/messages`, `DELETE /{id}/messages/{msgId}` (Sender only), `POST /{id}/clear` (sets caller's `cleared_before_at`) |
| **Notifications** `/api/v1/notifications` | `GET /` (Owner), `PATCH /{id}/read`, `POST /read-all`, `DELETE /{id}` |
| **Media Upload** `/api/v1/media` | `POST /upload-url` or `POST /upload` (`multipart/form-data`, bucket validation for `avatars`, `resumes`, `feed-media`, `project-media`, `community-resources`) |

---

## 8. Remaining Decisions to Confirm Before / During Early Phases

Per Phase 0 Task #10, these items are explicitly flagged rather than silently assumed:
1. **Pending Community Supabase Identity Mechanics (Verify in Phase 2 / implement in Phase 5):** Because Supabase Auth owns Community passwords and `community_requests` must not store plaintext passwords or duplicate hashes, we should verify in the target Supabase project whether the cleanest Admin API approach is:
   - *(Option A — Recommended)* On `POST /api/v1/community-requests`, Spring Boot calls Supabase Admin API (`POST /auth/v1/admin/users`) to create the user with `ban_duration: "none"`/`user_metadata: { account_type: "COMMUNITY", approved: false }` (or banned until approval via `ban_duration: "876000h"`), storing only `pending_supabase_user_id`. On Admin Approve, Spring Boot unbans/activates the Supabase user and creates `app_users(COMMUNITY)` + `communities`. On Admin Reject, Spring Boot deletes or permanently bans that pending Supabase user.
2. **Alumni `PENDING` / `REJECTED` Access Level (Phase 3 & 7):** Confirm whether unapproved (`PENDING` / `REJECTED`) alumni can still log in, edit profiles, and publish Home Feed posts (current frontend behavior, matching `UNVERIFIED` students) or if Home Feed posting requires `verification_status == 'APPROVED'`.
3. **Student USN on `/register` (Phase 3 / Phase 16):** Confirm whether Student registration should require `usn` at signup or leave `usn` optional until profile edit (`MyProfilePage`).
4. **Community Dashboard Events/Tasks Authorship Model (Phase 6):** Confirm whether `community_memberships` (`APPROVED` student members) should populate assignee/registrant dropdowns directly by `student_user_id` (while still supporting `member_name`/`member_email` display) and whether students can submit `community_discussions` entries and self-register for `community_events`.
