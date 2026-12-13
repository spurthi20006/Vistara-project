# Vistara — Backend Architecture & Development Blueprint

> **Purpose:** This document is the single source of truth for building the **Java 17 / Spring Boot / PostgreSQL** backend for **Vistara**, derived directly from a complete inspection of the existing React + Vite frontend codebase.
>
> **Scope Notice:** The frontend is already built and currently operates using React state, `localStorage`/`sessionStorage`, and mock seed files (`src/data/mockData.js`, `src/data/communityDashboardSeed.js`). No backend API calls exist yet. This blueprint documents every implemented feature, role rule, data contract, business workflow, and frontend-to-backend integration requirement, while explicitly calling out gaps and incomplete frontend areas.

---

## Table of Contents

1. [Project Overview & Objectives](#1-project-overview--objectives)
2. [Existing Frontend Audit](#2-existing-frontend-audit)
3. [User Roles, Permissions & Authorization](#3-user-roles-permissions--authorization)
4. [Entities & Database Design (PostgreSQL)](#4-entities--database-design-postgresql)
5. [REST API Specification](#5-rest-api-specification)
6. [Authentication & Security Architecture](#6-authentication--security-architecture)
7. [Backend Business Logic & Workflows](#7-backend-business-logic--workflows)
8. [Recommended Backend Architecture](#8-recommended-backend-architecture)
9. [Frontend & Backend Integration Guide](#9-frontend--backend-integration-guide)
10. [Architecture & Workflow Diagrams](#10-architecture--workflow-diagrams)
11. [Backend Development Roadmap](#11-backend-development-roadmap)
12. [Assumptions, Frontend Gaps & Open Questions](#12-assumptions-frontend-gaps--open-questions)

---

## 1. Project Overview & Objectives

### 1.1 Overview
**Vistara** is a unified **Campus & Alumni Network** portal built for **Bapuji Institute of Engineering and Technology (BIET)** (`Shamanur Road, Davanagere, Karnataka 577004`, contact `connect@vistara.edu.in`). It connects current engineering/design students, graduated alumni mentors, campus technical communities/clubs, and event coordinators across **13 academic branches** (`CAMPUS_BRANCHES`).

### 1.2 Target Users
1. **Current Students (`student`)**: Discover alumni mentors and peers, showcase capstone/buildathon projects, find hackathon teammates, join campus clubs, ask technical/career questions, and message mentors or peers.
2. **Alumni Mentors (`alumni`)**: Publish career/internship/AMA broadcast posts (with media attachments), mentor/guide/fund student projects, answer student Q&A threads, connect with students/peers, and message directly.
3. **Campus Communities (`community`)**: Student-led clubs, guilds, and labs (e.g., *Systems & Cloud Guild*, *AI Research Collective*, *Campus Design Studio*, *Open Source Society*, *Robotics & Embedded Lab*) operating through a dedicated 10-section management dashboard (members, join requests, announcements, events & attendance, tasks, discussions, resources, meetings, analytics, and activity logs).
4. **Campus / Hackathon Coordinators (`coordinator`)**: Referenced in authorization and review workflows (e.g., reviewing hackathon team applications and viewing all scoped teammate/hackathon posts). *(See [Section 12](#12-assumptions-frontend-gaps--open-questions) regarding the missing login/registration UI for this role.)*

### 1.3 Problems Solved
- **Fragmented Mentorship & Opportunity Discovery**: Centralizes verified alumni profiles, referrals, AMAs, and project mentorship badges (`Mentored by`, `Guided by`, `Funded by`).
- **Disjointed Hackathon Team Formation**: Provides student teammate availability flags with deadline auto-expiry, audience visibility scoping (`Public`, `Connections Only`, `Department Specific`), and team applications.
- **Unstructured Club Operations**: Replaces scattered spreadsheets/chats with a unified Community Management Dashboard tracking rosters, RSVPs/check-ins, action items, meeting minutes, and documents.
- **Project & Portfolio Visibility**: Gives students a structured showcase with tech stacks, GitHub/deployment URLs, demo videos, likes, verified certificates, internships, and downloadable resumes.

---

## 2. Existing Frontend Audit

### 2.1 Frontend Technology Stack
- **Framework**: React `18.3.1` with Vite `5.4.11` (`package.json`)
- **Routing**: `react-router-dom` `6.28.0` (`src/App.jsx`)
- **Head/SEO**: `react-helmet-async` `2.0.5` (`src/components/PageMeta.jsx`)
- **State & Persistence**: `AppDataContext` (`src/context/AppDataContext.jsx`), `ToastContext` (`src/context/ToastContext.jsx`), `useCommunityDashboard` (`src/hooks/useCommunityDashboard.js`), `useLocalStorage` (`src/hooks/useLocalStorage.js`)

### 2.2 Complete Route & Page Inventory (`src/App.jsx`)

| Route | Component | Auth Guard | Role Restrictions |
|---|---|---|---|
| `/login` | `LoginPage` | Public | Accessible to all; redirects to `/profile` (`community`) or `/` on sign-in |
| `/register` | `RegisterPage` | Public | Captures UTM params from `sessionStorage`; redirects on registration |
| `/` | `HomePage` | `ProtectedRoute` | Blocked for `community` (redirects to `/profile`). Hides Communities tab for `alumni` |
| `/alumni` | `AlumniPage` | `ProtectedRoute` | Blocked for `community` |
| `/alumni/:id` | `ProfileDetailPage (kind="alumni")` | `ProtectedRoute allowCommunity` | Accessible to `student`, `alumni`, `coordinator`, `community` |
| `/students` | `StudentsPage` | `ProtectedRoute` | Blocked for `community` |
| `/students/:id` | `ProfileDetailPage (kind="student")` | `ProtectedRoute allowCommunity` | Accessible to `student`, `alumni`, `coordinator`, `community` |
| `/communities` | `CommunitiesPage` | `ProtectedRoute disallowedRoles={['alumni']}` | Blocked for `alumni` and `community` |
| `/communities/:id` | `CommunityDetailPage` | `ProtectedRoute disallowedRoles={['alumni']}` | Blocked for `alumni` and `community` |
| `/projects` | `ProjectsPage` | `ProtectedRoute` | Blocked for `community` |
| `/projects/:id` | `ProjectDetailPage` | `ProtectedRoute` | Blocked for `community` |
| `/questions` | `QuestionsPage` | `ProtectedRoute` | Blocked for `community`. `alumni` cannot ask questions |
| `/hackathons` | `HackathonsPage` | `ProtectedRoute disallowedRoles={['alumni']}` | Blocked for `alumni` and `community` |
| `/hackathons/:id` | `HackathonDetailPage` | `ProtectedRoute disallowedRoles={['alumni']}` | Blocked for `alumni` and `community` |
| `/messages` | `MessagesPage` | `ProtectedRoute` | Blocked for `community` |
| `/notifications` | `NotificationsPage` | `ProtectedRoute allowCommunity` | Accessible to all authenticated roles |
| `/profile` | `MyProfilePage` | `ProtectedRoute allowCommunity` | Renders `CommunityDashboard` for `community`; `MemberProfilePage` for others |
| `*` | `NotFoundPage` | Public | 404 fallback |

### 2.3 Major Modules & Current Persistence Audit

| Module | Source Files | Current Storage Mechanism | Implemented vs. Incomplete |
|---|---|---|---|
| **Auth & Onboarding** | `LoginPage.jsx`, `RegisterPage.jsx`, `utm.js` | `localStorage` (`vistara-current-user`), `sessionStorage` (`vistara-utm-params`) | **Mocked**: `loginAsRole` ignores password & merges hardcoded `DEFAULT_MEMBER_PROFILES`; `RegisterPage` validates password but discards it and lacks `usn` input & `coordinator` option |
| **Campus Feed** | `HomePage.jsx`, `AlumniPostInteractions.jsx`, `AlumniPostTagPicker.jsx` | `localStorage` (`vistara-alumni-posts`, `vistara-projects-v1`) + `useState` (`communityUpdates`, `questions`) | **Implemented**: Unified chronological feed, tab/tag/search filtering, alumni broadcast modal with media, post likes & comments |
| **Alumni & Student Directories** | `AlumniPage.jsx`, `StudentsPage.jsx`, `ProfileDetailPage.jsx`, `SiteSearch.jsx` | `localStorage` (`vistara-alumni-v1`, `vistara-students-v1`) | **Implemented** with **Gap**: "+ Add Alumni/Student Profile" buttons only render when `!currentUser`, making them unreachable behind `ProtectedRoute`. `ProfileCardLinks.jsx` is unused |
| **My Profile & Professional Links** | `MyProfilePage.jsx`, `ProfessionalLinksSection.jsx`, `professionalLinks.js` | `localStorage` (`vistara-current-user`, `vistara-students-v1`, `vistara-alumni-v1`) | **Implemented**: Avatar presets/upload (5MB), skills chips, certificates, experiences, resume upload (5MB PDF/DOC/DOCX as DataURL) or URL, LinkedIn/GitHub/Portfolio strict URL validators, teammate search modal with visibility & deadline |
| **Peer Connections** | `AppDataContext.jsx`, `AlumniPage.jsx`, `StudentsPage.jsx`, `NotificationBell.jsx` (navbar) | `localStorage` (`vistara-peers-by-user`) | **Implemented**: Bidirectional `pending`/`incoming`/`connected` state, accept/decline/cancel/remove with confirmation modal |
| **Campus Communities (Public)** | `CommunitiesPage.jsx`, `CommunityDetailPage.jsx` | `useState` (`INITIAL_COMMUNITIES`, `INITIAL_COMMUNITY_UPDATES`) — **ephemeral** | **Partial/Split**: `joinCommunity` immediately increments `membersCount` in `useState` AND writes a pending `joinRequests` item to `vistara-community-dashboard-v1`. `communityUpdates` has `commentsCount` in seed data but no commenting UI |
| **Community Management Dashboard** | `CommunityDashboard.jsx`, `OverviewAndAnalytics.jsx`, `MembersAndTasks.jsx`, `AnnouncementsAndDiscussions.jsx`, `EventsResourcesMeetings.jsx`, `useCommunityDashboard.js` | `localStorage` (`vistara-community-dashboard-v1`) | **Implemented**: Full 10-section workspace with automatic `activityLog` auditing and computed analytics |
| **Projects & Alumni Support** | `ProjectsPage.jsx`, `ProjectDetailPage.jsx`, `ProjectAlumniSupport.jsx`, `ProjectLikeButton.jsx`, `ProjectVideoPlayer.jsx` | `localStorage` (`vistara-projects-v1`) | **Implemented**: Owner-restricted edit/delete, domain filter, screenshot (5MB) & video (25MB or YouTube URL) support, likes (`likedBy`), alumni support join/change-role/leave (`Mentored by`, `Guided by`, `Funded by`) |
| **Campus Q&A Forum** | `QuestionsPage.jsx` | `useState` (`INITIAL_QUESTIONS`) — **ephemeral** | **Implemented**: Topic tag filter, ask question (blocked for `alumni`), upvote (no per-user deduplication in `QuestionsPage`), answer submission |
| **Hackathons & Team Apps** | `HackathonsPage.jsx`, `HackathonDetailPage.jsx`, `VisibilitySelector.jsx`, `HackathonTeamMatcher.jsx` | `useState` (`INITIAL_HACKATHONS`, `INITIAL_HACKATHON_APPLICATIONS`) — **ephemeral** | **Partial**: Applications & coordinator accept/reject work in memory; no Hackathon CRUD UI; `HackathonTeamMatcher.jsx` is implemented (5-pillar analyzer) but **not wired** into any page |
| **Direct Messaging** | `MessagesPage.jsx` | `localStorage` (`vistara-messages-by-thread`) | **Implemented**: 1-to-1 threads keyed by sorted `[id1, id2].join('__')`, contact search & role filter, delete message, clear thread history |
| **Notifications** | `NotificationBell.jsx`, `NotificationsPage.jsx`, `notifications.js` | `localStorage` (`vistara-notifications-by-user-v1`) | **Implemented**: Dual bell UX (navbar = connection requests; floating = activity notifications), role-filtered inbox, read/unread toggle, mark all read, delete |

### 2.4 Reference Constants in Frontend (`src/data/mockData.js`)
- **13 Campus Branches (`CAMPUS_BRANCHES`)**: `CS&E`, `IS&E`, `CS&DS`, `AIML`, `CS&BS`, `CS&D`, `EC&E`, `EEE`, `BT`, `Chemical`, `Civil`, `Mechanical`, `Textile`.
- **8 Preset Alumni Post Tags (`ALUMNI_POST_TAGS`)**: `Internship`, `Job Opening`, `Referral`, `Mentorship`, `AMA / Workshop`, `Research`, `Project Guidance`, `Career Advice`.
- **3 Alumni Project Support Roles (`ALUMNI_PROJECT_ROLES`)**: `Mentored by`, `Guided by`, `Funded by`.
- **4 Q&A Topic Tags (`QuestionsPage.jsx`)**: `Internships`, `Accessibility`, `Research`, `Campus Life`.
- **3 Audience Visibility Modes (`VisibilitySelector.jsx`)**: `public`, `connections`, `department`.

---

## 3. User Roles, Permissions & Authorization

### 3.1 Identified Roles
1. **`ROLE_STUDENT`** (`student`)
2. **`ROLE_ALUMNI`** (`alumni`)
3. **`ROLE_COMMUNITY`** (`community`)
4. **`ROLE_COORDINATOR`** (`coordinator`) — backend must support this role fully for hackathon review and scoped visibility override, even though frontend login UI currently omits it.

### 3.2 Role Capability Matrix

| Capability / Module | `STUDENT` | `ALUMNI` | `COMMUNITY` | `COORDINATOR` |
|---|---|---|---|---|
| **Register / Login** | Yes | Yes | Yes | Backend-seeded / Admin-provisioned (or Login if added) |
| **Home Campus Feed** | Read all feed types | Read feed **excluding** Community Updates | Blocked (`→ /profile`) | Read all feed types |
| **Alumni Broadcast Posts (`+ Post`)** | View, Like, Comment, Delete own comment | Create, View, Like, Comment, Delete own comment / any comment on own post | Blocked from feed | View, Like, Comment |
| **Alumni & Student Directories** | View, Search, Filter, Connect, Message | View, Search, Filter, Connect, Message | View individual `/students/:id` & `/alumni/:id` only (from dashboard) | View, Search, Filter, Connect, Message |
| **Own Profile & Links** | Full edit + Resume upload/URL + Certs + Exp + Teammate Search | Edit (`jobRole` & `company` mandatory, `mentorshipTopics`, no Resume/Certs/Exp/Teammate Search) | Edit Community Info (`name`, `category`, `location`, `meetingSchedule`, `bio`) inside Dashboard | Profile edit (standard member fields) |
| **Campus Communities (Browse/Join)** | Browse, Filter, View detail, Join/Leave, Like updates | **Forbidden** (403 + UI hidden) | **Forbidden** on `/communities` directory; manages own club via `/profile` | Browse, View, Join/Leave |
| **Community Management Dashboard** | **Forbidden** | **Forbidden** | **Full access** to own community's 10 sections | Optional oversight (recommended read/audit or restricted to `COMMUNITY` owner) |
| **Projects Showcase** | Create, View, Like, Edit/Delete **own** projects, credit alumni | Create, View, Like, Edit/Delete **own** projects, Join/Change Role/Leave others' projects as Alumni Support | **Forbidden** | View, Like, Edit/Delete **own** projects |
| **Campus Q&A Forum** | Ask question, Upvote, Answer | **Cannot ask** questions; Can Upvote & Answer | **Forbidden** | Ask question, Upvote, Answer |
| **Hackathons & Applications** | Browse hackathons, Submit team application, Delete **own** application | **Forbidden** (403 + UI hidden) | **Forbidden** | Browse hackathons, View **all** scoped applications, **Accept / Reject** applications, Manage hackathons |
| **Direct Messaging** | Chat with Students & Alumni, Delete own messages, Clear thread | Chat with Students & Alumni, Delete own messages, Clear thread | **Forbidden** (not in contact list / route blocked) | Chat with Students & Alumni |
| **Notifications** | View all non-community-admin types; Mark read/unread; Delete | View non-community/non-hackathon types only; Mark read/unread; Delete | View own community-scoped notifications only | View all relevant notifications |

### 3.3 Authorization Rules
- **Authentication Required**: Every endpoint except `POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `GET /api/v1/meta/branches`, and health/OpenAPI docs requires a valid JWT Bearer token.
- **Ownership Enforcement**:
  - Profile & Professional Links (`PUT /api/v1/users/me/**`, `POST /api/v1/students/{id}/resume`): Authenticated user's `id` must match `{id}`. Alumni are rejected (`403`) from uploading resumes.
  - Projects (`PUT/DELETE /api/v1/projects/{id}`): `project.ownerId == currentUser.id`.
  - Alumni Post Comments (`DELETE /api/v1/alumni-posts/{postId}/comments/{commentId}`): `comment.authorId == currentUser.id || post.authorId == currentUser.id`.
  - Hackathon Applications (`DELETE /api/v1/hackathon-applications/{id}`): `application.submittedById == currentUser.id`.
  - Hackathon Application Review (`PATCH /api/v1/hackathon-applications/{id}/status`): `ROLE_COORDINATOR` only.
  - Community Dashboard (`/api/v1/community-dashboard/**`): `ROLE_COMMUNITY` only, scoped strictly to `community.ownerUserId == currentUser.id` (prevents Community A from mutating Community B's roster/events/logs).
  - Direct Messages (`DELETE /api/v1/messages/{messageId}`): `message.senderId == currentUser.id`.

---

## 4. Entities & Database Design (PostgreSQL)

All IDs use `UUID` (or string slugs like `stu-kabir-sharma` / `UUID` with `external_id` if preserving seed IDs) — `UUID` primary keys with optional `slug` / seed compatibility are recommended. Below, `UUID` is used as the primary key standard.

### 4.1 Core Identity & Profile Entities

#### 1. `users` (`User`)
- **Purpose**: Unified authentication principal and shared identity fields across all roles.
- **PK**: `id` (`UUID`)
- **Attributes**:
  - `email` (`VARCHAR(255)`, **NOT NULL**, **UNIQUE**)
  - `password_hash` (`VARCHAR(255)`, **NOT NULL**)
  - `name` (`VARCHAR(150)`, **NOT NULL**)
  - `role` (`VARCHAR(20)`, **NOT NULL** — Enum: `STUDENT`, `ALUMNI`, `COMMUNITY`, `COORDINATOR`)
  - `role_label` (`VARCHAR(50)`, **NOT NULL**)
  - `usn` (`VARCHAR(20)`, nullable — e.g. `1IP22CS042`, uppercase normalized)
  - `department` (`VARCHAR(120)`, nullable — matches `CAMPUS_BRANCHES[].name`)
  - `avatar_url` (`TEXT`, nullable)
  - `bio` (`TEXT`, nullable)
  - `utm_source` (`VARCHAR(100)`, nullable)
  - `utm_medium` (`VARCHAR(100)`, nullable)
  - `utm_campaign` (`VARCHAR(100)`, nullable)
  - `is_active` (`BOOLEAN`, **NOT NULL**, default `true`)
  - `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)
  - `updated_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)
- **Relationships**: 1:1 with `student_profiles`, `alumni_profiles`, or `communities`.

#### 2. `student_profiles` (`StudentProfile`)
- **Purpose**: Student-specific academic details, professional links, resume metadata, and hackathon teammate finder configuration.
- **PK / FK**: `user_id` (`UUID`, **PK**, **FK → `users.id` ON DELETE CASCADE**)
- **Attributes**:
  - `academic_year` (`VARCHAR(40)`, **NOT NULL**, default `'1st Year B.E'`)
  - `skills` (`TEXT[]` or JSONB, default `'[]'`)
  - `interests` (`TEXT[]` or JSONB, default `'[]'`)
  - `linkedin_url` (`VARCHAR(500)`, nullable)
  - `github_url` (`VARCHAR(500)`, nullable)
  - `portfolio_url` (`VARCHAR(500)`, nullable)
  - `resume_url` (`TEXT`, nullable — stored file URL or external link)
  - `resume_name` (`VARCHAR(255)`, nullable)
  - `resume_size` (`BIGINT`, **NOT NULL**, default `0`)
  - `looking_for_team` (`BOOLEAN`, **NOT NULL**, default `false`)
  - `preferred_track` (`VARCHAR(120)`, nullable, default `'Campus Sustainability'`)
  - `teammate_deadline` (`DATE`, nullable)
  - `teammate_note` (`TEXT`, nullable)
  - `teammate_visibility` (`VARCHAR(20)`, **NOT NULL**, default `'PUBLIC'` — `PUBLIC | CONNECTIONS | DEPARTMENT`)
  - `teammate_departments` (`TEXT[]` or JSONB, default `'[]'`)
- **Relationships**: 1:1 `users`; 1:N `student_certificates`, `student_experiences`.

#### 3. `student_certificates` (`StudentCertificate`)
- **Purpose**: Verified credentials on a student's profile.
- **PK**: `id` (`UUID`)
- **FK**: `student_id` (`UUID`, **NOT NULL**, **FK → `student_profiles.user_id` ON DELETE CASCADE**)
- **Attributes**: `title` (`VARCHAR(200)`, **NOT NULL**), `issuer` (`VARCHAR(150)`, **NOT NULL**), `url` (`VARCHAR(500)`, nullable), `issue_date` (`VARCHAR(60)`, nullable).

#### 4. `student_experiences` (`StudentExperience`)
- **Purpose**: Internships and campus leadership roles on a student's profile.
- **PK**: `id` (`UUID`)
- **FK**: `student_id` (`UUID`, **NOT NULL**, **FK → `student_profiles.user_id` ON DELETE CASCADE**)
- **Attributes**: `role` (`VARCHAR(150)`, **NOT NULL**), `company` (`VARCHAR(150)`, **NOT NULL**), `duration` (`VARCHAR(100)`, nullable), `description` (`TEXT`, nullable).

#### 5. `alumni_profiles` (`AlumniProfile`)
- **Purpose**: Alumni mentor career details, mentorship topics, and professional links (no resume).
- **PK / FK**: `user_id` (`UUID`, **PK**, **FK → `users.id` ON DELETE CASCADE**)
- **Attributes**:
  - `job_role` (`VARCHAR(150)`, **NOT NULL**)
  - `company` (`VARCHAR(150)`, **NOT NULL**)
  - `location` (`VARCHAR(150)`, nullable)
  - `graduation_year` (`INTEGER`, **NOT NULL**)
  - `skills` (`TEXT[]` or JSONB, default `'[]'`)
  - `mentorship_topics` (`TEXT[]` or JSONB, default `'[]'`)
  - `linkedin_url` (`VARCHAR(500)`, nullable)
  - `github_url` (`VARCHAR(500)`, nullable)
  - `portfolio_url` (`VARCHAR(500)`, nullable)

---

### 4.2 Networking, Messaging & Notification Entities

#### 6. `connections` (`Connection`)
- **Purpose**: Peer/mentor connection graph (`pending`, `connected`, `declined`).
- **PK**: `id` (`UUID`)
- **FKs**: `requester_id` (`UUID`, **NOT NULL**, **FK → `users.id`**), `recipient_id` (`UUID`, **NOT NULL**, **FK → `users.id`**)
- **Attributes**:
  - `status` (`VARCHAR(20)`, **NOT NULL**, default `'PENDING'` — `PENDING | CONNECTED`)
  - `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)
  - `updated_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)
- **Unique Constraints**: `UNIQUE (requester_id, recipient_id)` + check constraint `requester_id <> recipient_id` (service prevents duplicate inverse pairs `(A,B)` and `(B,A)`).

#### 7. `direct_messages` (`DirectMessage`)
- **Purpose**: 1-to-1 direct messages between students, alumni, and coordinators.
- **PK**: `id` (`UUID`)
- **FKs**: `sender_id` (`UUID`, **NOT NULL**, **FK → `users.id`**), `recipient_id` (`UUID`, **NOT NULL**, **FK → `users.id`**)
- **Attributes**:
  - `thread_key` (`VARCHAR(100)`, **NOT NULL**, indexed — canonical sorted `min(senderId, recipientId) + "__" + max(senderId, recipientId)`)
  - `text` (`TEXT`, **NOT NULL**)
  - `hidden_for_sender` (`BOOLEAN`, **NOT NULL**, default `false` — supports per-user clear history)
  - `hidden_for_recipient` (`BOOLEAN`, **NOT NULL**, default `false`)
  - `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)

#### 8. `notifications` (`Notification`)
- **Purpose**: Role-filtered inbox items for connection requests, messages, project activity, hackathons, announcements, opportunities, and community dashboard alerts.
- **PK**: `id` (`UUID`)
- **FKs**: `recipient_id` (`UUID`, **NOT NULL**, **FK → `users.id` ON DELETE CASCADE**), `actor_id` (`UUID`, nullable, **FK → `users.id` ON DELETE SET NULL**), `community_id` (`UUID`, nullable, **FK → `communities.id` ON DELETE CASCADE**)
- **Attributes**:
  - `type` (`VARCHAR(40)`, **NOT NULL** — `CONNECTION_REQUEST`, `CONNECTION_ACCEPTED`, `MESSAGE`, `ENGAGEMENT`, `PROJECT_INTERACTION`, `HACKATHON_EVENT`, `ANNOUNCEMENT`, `OPPORTUNITY`, `COMMUNITY_JOIN_REQUEST`, `COMMUNITY_EVENT`, `COMMUNITY_FEEDBACK`, `COMMUNITY_TASK`, `COMMUNITY_UPDATE`)
  - `title` (`VARCHAR(255)`, **NOT NULL**)
  - `description` (`TEXT`, **NOT NULL**)
  - `actor_name` (`VARCHAR(150)`, **NOT NULL**)
  - `actor_role` (`VARCHAR(150)`, nullable)
  - `actor_avatar` (`TEXT`, nullable)
  - `target_url` (`VARCHAR(255)`, **NOT NULL**, default `'/'`)
  - `is_read` (`BOOLEAN`, **NOT NULL**, default `false`)
  - `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)

---

### 4.3 Campus Feed, Projects & Q&A Entities

#### 9. `alumni_posts` (`AlumniPost`)
- **Purpose**: Alumni broadcast posts (AMAs, internships, referrals, workshops) with optional media/file attachments.
- **PK**: `id` (`UUID`)
- **FK**: `author_id` (`UUID`, **NOT NULL**, **FK → `users.id` ON DELETE CASCADE**)
- **Attributes**:
  - `title` (`VARCHAR(255)`, **NOT NULL**)
  - `content` (`TEXT`, **NOT NULL**)
  - `category` (`VARCHAR(100)`, **NOT NULL**, default `'Mentorship'`)
  - `tags` (`TEXT[]` or JSONB, default `'[]'`)
  - `link_url` (`VARCHAR(500)`, nullable)
  - `schedule` (`VARCHAR(150)`, nullable)
  - `photo_url` (`TEXT`, nullable)
  - `video_url` (`TEXT`, nullable)
  - `file_attachment_name` (`VARCHAR(255)`, nullable)
  - `file_attachment_size` (`VARCHAR(40)`, nullable)
  - `file_attachment_url` (`TEXT`, nullable)
  - `likes_count` (`INTEGER`, **NOT NULL**, default `0`)
  - `comments_count` (`INTEGER`, **NOT NULL**, default `0`)
  - `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)
  - `updated_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)

#### 10. `alumni_post_likes` (`AlumniPostLike`)
- **Purpose**: Tracks unique user likes on alumni posts (prevents duplicate likes).
- **PK**: Composite `(post_id, user_id)`
- **FKs**: `post_id` (**FK → `alumni_posts.id` ON DELETE CASCADE**), `user_id` (**FK → `users.id` ON DELETE CASCADE**)
- **Attributes**: `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).

#### 11. `alumni_post_comments` (`AlumniPostComment`)
- **Purpose**: Comments on alumni posts.
- **PK**: `id` (`UUID`)
- **FKs**: `post_id` (`UUID`, **NOT NULL**, **FK → `alumni_posts.id` ON DELETE CASCADE**), `author_id` (`UUID`, **NOT NULL**, **FK → `users.id` ON DELETE CASCADE**)
- **Attributes**: `text` (`TEXT`, **NOT NULL**), `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).

#### 12. `projects` (`Project`)
- **Purpose**: Student/member project showcase with tech stack, links, media, and likes.
- **PK**: `id` (`UUID`)
- **FK**: `owner_id` (`UUID`, **NOT NULL**, **FK → `users.id` ON DELETE CASCADE**)
- **Attributes**:
  - `title` (`VARCHAR(200)`, **NOT NULL**)
  - `domain` (`VARCHAR(100)`, **NOT NULL**)
  - `thumbnail_url` (`TEXT`, nullable)
  - `video_url` (`TEXT`, nullable)
  - `summary` (`VARCHAR(500)`, **NOT NULL**)
  - `description` (`TEXT`, **NOT NULL**)
  - `tech_stack` (`TEXT[]` or JSONB, **NOT NULL**)
  - `team_members` (`TEXT[]` or JSONB, **NOT NULL**)
  - `github_url` (`VARCHAR(500)`, **NOT NULL**)
  - `deployment_url` (`VARCHAR(500)`, **NOT NULL**)
  - `likes_count` (`INTEGER`, **NOT NULL**, default `0`)
  - `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)
  - `updated_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)

#### 13. `project_likes` (`ProjectLike`)
- **Purpose**: Tracks unique user likes on projects.
- **PK**: Composite `(project_id, user_id)`
- **FKs**: `project_id` (**FK → `projects.id` ON DELETE CASCADE**), `user_id` (**FK → `users.id` ON DELETE CASCADE**)

#### 14. `project_alumni_supports` (`ProjectAlumniSupport`)
- **Purpose**: Alumni mentorship/guidance/funding attribution on projects.
- **PK**: `id` (`UUID`)
- **FKs**: `project_id` (`UUID`, **NOT NULL**, **FK → `projects.id` ON DELETE CASCADE**), `alumni_user_id` (`UUID`, nullable — allows crediting external/unlinked alumni by name)
- **Attributes**:
  - `alumni_name` (`VARCHAR(150)`, **NOT NULL**)
  - `role_type` (`VARCHAR(30)`, **NOT NULL** — `MENTORED_BY | GUIDED_BY | FUNDED_BY`)
  - `company` (`VARCHAR(150)`, nullable)
  - `job_role` (`VARCHAR(150)`, nullable)
  - `joined_at` (`DATE`, **NOT NULL**, default `CURRENT_DATE`)
- **Unique Constraints**: `UNIQUE (project_id, alumni_user_id)` (when `alumni_user_id IS NOT NULL`).

#### 15. `questions` (`Question`) & 16. `question_upvotes` (`QuestionUpvote`) & 17. `question_answers` (`QuestionAnswer`)
- **`questions`**: `id` (`UUID`, **PK**), `author_id` (`UUID`, **NOT NULL**, **FK → `users.id`**), `title` (`VARCHAR(300)`, **NOT NULL**), `body` (`TEXT`, **NOT NULL**), `tag` (`VARCHAR(80)`, **NOT NULL**), `upvotes_count` (`INTEGER`, **NOT NULL**, default `1`), `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).
- **`question_upvotes`**: Composite PK `(question_id, user_id)` with FKs to `questions.id` and `users.id`.
- **`question_answers`**: `id` (`UUID`, **PK**), `question_id` (`UUID`, **NOT NULL**, **FK → `questions.id` ON DELETE CASCADE**), `author_id` (`UUID`, **NOT NULL**, **FK → `users.id`**), `body` (`TEXT`, **NOT NULL**), `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).

---

### 4.4 Communities & Community Dashboard Entities

#### 18. `communities` (`Community`)
- **Purpose**: Campus clubs/guilds/labs visible in `/communities` and managed via `/profile` by `COMMUNITY` accounts.
- **PK**: `id` (`UUID`)
- **FK**: `owner_user_id` (`UUID`, **UNIQUE**, **FK → `users.id` ON DELETE CASCADE**)
- **Attributes**:
  - `name` (`VARCHAR(150)`, **NOT NULL**, **UNIQUE**)
  - `category` (`VARCHAR(80)`, **NOT NULL**, default `'Campus Club'`)
  - `logo` (`VARCHAR(255)`, nullable — 2-char monogram or image URL)
  - `banner_url` (`TEXT`, nullable)
  - `lead_name` (`VARCHAR(150)`, **NOT NULL**)
  - `location` (`VARCHAR(200)`, nullable)
  - `meeting_schedule` (`VARCHAR(200)`, nullable)
  - `tags` (`TEXT[]` or JSONB, default `'[]'`)
  - `organizers` (`JSONB`, default `'[]'` — `[{userId, name, role, kind}]`)
  - `description` (`TEXT`, nullable)
  - `members_count` (`INTEGER`, **NOT NULL**, default `1`)
  - `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)
  - `updated_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)

#### 19. `community_members` (`CommunityMember`)
- **Purpose**: Unified roster and pending join requests for a community.
- **PK**: `id` (`UUID`)
- **FKs**: `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**), `user_id` (`UUID`, nullable, **FK → `users.id` ON DELETE SET NULL**)
- **Attributes**:
  - `name` (`VARCHAR(150)`, **NOT NULL**)
  - `email` (`VARCHAR(255)`, **NOT NULL**)
  - `department` (`VARCHAR(120)`, **NOT NULL**)
  - `academic_year` (`VARCHAR(40)`, **NOT NULL**)
  - `member_role` (`VARCHAR(80)`, **NOT NULL**, default `'Member'` — e.g. `President`, `Technical Lead`, `Member`)
  - `responsibility` (`TEXT`, nullable)
  - `status` (`VARCHAR(20)`, **NOT NULL**, default `'ACTIVE'` — `PENDING_JOIN | ACTIVE | INACTIVE | DECLINED`)
  - `join_message` (`TEXT`, nullable)
  - `engagement_score` (`INTEGER`, **NOT NULL**, default `75`)
  - `requested_at` (`DATE`, nullable)
  - `joined_at` (`DATE`, nullable)
- **Unique Constraints**: `UNIQUE (community_id, email)`.

#### 20. `community_announcements` (`CommunityAnnouncement`)
- **Purpose**: Draft, scheduled, and published community announcements.
- **PK**: `id` (`UUID`)
- **FK**: `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**)
- **Attributes**: `title` (`VARCHAR(255)`, **NOT NULL**), `content` (`TEXT`, **NOT NULL**), `audience` (`VARCHAR(80)`, **NOT NULL**, default `'All Members'`), `status` (`VARCHAR(20)`, **NOT NULL**, default `'PUBLISHED'` — `PUBLISHED | SCHEDULED | DRAFT`), `scheduled_for` (`TIMESTAMPTZ`, nullable), `pinned` (`BOOLEAN`, **NOT NULL**, default `false`), `views` (`INTEGER`, **NOT NULL**, default `0`), `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).

#### 21. `community_updates` (`CommunityUpdate`) & 22. `community_update_likes` (`CommunityUpdateLike`)
- **Purpose**: Public Campus Feed updates broadcast by communities when publishing announcements.
- **PK**: `id` (`UUID`)
- **FKs**: `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**), `author_id` (`UUID`, nullable, **FK → `users.id`**)
- **Attributes**: `title` (`VARCHAR(255)`, **NOT NULL**), `content` (`TEXT`, **NOT NULL**), `category` (`VARCHAR(80)`, **NOT NULL**), `schedule` (`VARCHAR(120)`, nullable), `likes_count` (`INTEGER`, **NOT NULL**, default `0`), `comments_count` (`INTEGER`, **NOT NULL**, default `0`), `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).
- **`community_update_likes`**: Composite PK `(update_id, user_id)`.

#### 23. `community_events` (`CommunityEvent`) & 24. `community_event_registrations` (`CommunityEventRegistration`)
- **`community_events`**: `id` (`UUID`, **PK**), `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**), `title` (`VARCHAR(255)`, **NOT NULL**), `event_date` (`DATE`, **NOT NULL**), `event_time` (`TIME`, **NOT NULL**), `venue` (`VARCHAR(200)`, **NOT NULL**), `capacity` (`INTEGER`, **NOT NULL**, default `50`), `description` (`TEXT`, nullable), `status` (`VARCHAR(20)`, **NOT NULL**, default `'UPCOMING'` — `UPCOMING | COMPLETED | DRAFT`).
- **`community_event_registrations`**: `id` (`UUID`, **PK**), `event_id` (`UUID`, **NOT NULL**, **FK → `community_events.id` ON DELETE CASCADE**), `user_id` (`UUID`, nullable, **FK → `users.id` ON DELETE SET NULL**), `member_name` (`VARCHAR(150)`, **NOT NULL**), `email` (`VARCHAR(255)`, **NOT NULL**), `status` (`VARCHAR(20)`, **NOT NULL**, default `'REGISTERED'` — `REGISTERED | CHECKED_IN | ABSENT`), `registered_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`). Unique: `UNIQUE (event_id, email)`.

#### 25. `community_tasks` (`CommunityTask`)
- **PK**: `id` (`UUID`)
- **FK**: `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**)
- **Attributes**: `title` (`VARCHAR(255)`, **NOT NULL**), `assignee_name` (`VARCHAR(150)`, **NOT NULL**, default `'Unassigned'`), `priority` (`VARCHAR(20)`, **NOT NULL**, default `'MEDIUM'` — `HIGH | MEDIUM | LOW`), `deadline` (`DATE`, **NOT NULL**), `status` (`VARCHAR(20)`, **NOT NULL**, default `'PENDING'` — `PENDING | IN_PROGRESS | COMPLETED`), `notes` (`TEXT`, nullable).

#### 26. `community_discussions` (`CommunityDiscussion`)
- **PK**: `id` (`UUID`)
- **FK**: `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**)
- **Attributes**: `author_name` (`VARCHAR(150)`, **NOT NULL**), `author_role` (`VARCHAR(100)`, **NOT NULL**), `type` (`VARCHAR(20)`, **NOT NULL**, default `'QUERY'` — `QUERY | SUGGESTION | FEEDBACK`), `subject` (`VARCHAR(255)`, **NOT NULL**), `message` (`TEXT`, **NOT NULL**), `status` (`VARCHAR(20)`, **NOT NULL**, default `'OPEN'` — `OPEN | IN_REVIEW | RESOLVED`), `reply` (`TEXT`, nullable), `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).

#### 27. `community_resources` (`CommunityResource`)
- **PK**: `id` (`UUID`)
- **FK**: `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**)
- **Attributes**: `title` (`VARCHAR(255)`, **NOT NULL**), `category` (`VARCHAR(40)`, **NOT NULL**, default `'DOCUMENT'` — `PDF | GUIDELINES | MEETING_RECORD | TEMPLATE | DOCUMENT`), `file_name` (`VARCHAR(255)`, **NOT NULL**), `file_size` (`VARCHAR(40)`, **NOT NULL**), `file_url` (`TEXT`, **NOT NULL**), `uploaded_by` (`VARCHAR(150)`, **NOT NULL**), `description` (`TEXT`, nullable), `uploaded_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).

#### 28. `community_meetings` (`CommunityMeeting`)
- **PK**: `id` (`UUID`)
- **FK**: `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**)
- **Attributes**: `title` (`VARCHAR(255)`, **NOT NULL**), `meeting_date` (`DATE`, **NOT NULL**), `meeting_time` (`TIME`, **NOT NULL**), `location` (`VARCHAR(200)`, **NOT NULL**), `status` (`VARCHAR(20)`, **NOT NULL**, default `'SCHEDULED'` — `SCHEDULED | COMPLETED`), `attendees_count` (`INTEGER`, **NOT NULL**, default `5`), `agenda` (`TEXT[]` or JSONB, default `'[]'`), `minutes` (`TEXT`, nullable), `decisions` (`TEXT[]` or JSONB, default `'[]'`).

#### 29. `community_activity_logs` (`CommunityActivityLog`)
- **PK**: `id` (`UUID`)
- **FK**: `community_id` (`UUID`, **NOT NULL**, **FK → `communities.id` ON DELETE CASCADE**)
- **Attributes**: `category` (`VARCHAR(50)`, **NOT NULL**), `action` (`VARCHAR(150)`, **NOT NULL**), `detail` (`TEXT`, **NOT NULL**), `actor_name` (`VARCHAR(150)`, **NOT NULL**), `created_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`).

---

### 4.5 Hackathons & Applications Entities

#### 30. `hackathons` (`Hackathon`)
- **PK**: `id` (`UUID`)
- **Attributes**:
  - `title` (`VARCHAR(200)`, **NOT NULL**)
  - `banner_url` (`TEXT`, nullable)
  - `date_label` (`VARCHAR(100)`, **NOT NULL**)
  - `mode` (`VARCHAR(150)`, **NOT NULL**)
  - `location` (`VARCHAR(255)`, **NOT NULL**)
  - `prize_pool` (`VARCHAR(150)`, nullable)
  - `tracks` (`TEXT[]` or JSONB, default `'[]'`)
  - `eligibility` (`TEXT`, nullable)
  - `registration_deadline` (`VARCHAR(100)`, nullable)
  - `schedule` (`JSONB`, default `'[]'`)
  - `sponsors` (`JSONB`, default `'[]'`)
  - `description` (`TEXT`, **NOT NULL**)

#### 31. `hackathon_applications` (`HackathonApplication`)
- **PK**: `id` (`UUID`)
- **FKs**: `hackathon_id` (`UUID`, nullable, **FK → `hackathons.id` ON DELETE SET NULL** — nullable because `HackathonsPage` lets students type a custom hackathon name), `submitted_by_id` (`UUID`, **NOT NULL**, **FK → `users.id` ON DELETE CASCADE**), `reviewed_by_id` (`UUID`, nullable, **FK → `users.id` ON DELETE SET NULL**)
- **Attributes**:
  - `hackathon_title` (`VARCHAR(200)`, **NOT NULL**)
  - `hackathon_url` (`VARCHAR(500)`, nullable)
  - `team_finder_deadline` (`DATE`, nullable)
  - `other_info` (`TEXT`, nullable)
  - `team_name` (`VARCHAR(150)`, **NOT NULL**)
  - `lead_name` (`VARCHAR(150)`, **NOT NULL**)
  - `lead_email` (`VARCHAR(255)`, **NOT NULL**)
  - `domain` (`VARCHAR(120)`, **NOT NULL**)
  - `project_type` (`VARCHAR(60)`, nullable — `Software` / `Hardware`)
  - `member_count` (`INTEGER`, **NOT NULL** — check `2 <= member_count <= 4`)
  - `pitch` (`TEXT`, **NOT NULL**)
  - `status` (`VARCHAR(20)`, **NOT NULL**, default `'PENDING'` — `PENDING | ACCEPTED | REJECTED`)
  - `visibility` (`VARCHAR(20)`, **NOT NULL**, default `'PUBLIC'` — `PUBLIC | CONNECTIONS | DEPARTMENT`)
  - `target_departments` (`TEXT[]` or JSONB, default `'[]'`)
  - `submitted_at` (`TIMESTAMPTZ`, **NOT NULL**, default `NOW()`)
  - `reviewed_at` (`TIMESTAMPTZ`, nullable)

---

### 4.6 Complete Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o| STUDENT_PROFILES : "has student profile"
    USERS ||--o| ALUMNI_PROFILES : "has alumni profile"
    USERS ||--o| COMMUNITIES : "owns community"
    STUDENT_PROFILES ||--o{ STUDENT_CERTIFICATES : "earns"
    STUDENT_PROFILES ||--o{ STUDENT_EXPERIENCES : "records"

    USERS ||--o{ CONNECTIONS : "requests or receives"
    USERS ||--o{ DIRECT_MESSAGES : "sends or receives"
    USERS ||--o{ NOTIFICATIONS : "receives"

    USERS ||--o{ ALUMNI_POSTS : "publishes"
    ALUMNI_POSTS ||--o{ ALUMNI_POST_LIKES : "liked via"
    USERS ||--o{ ALUMNI_POST_LIKES : "likes"
    ALUMNI_POSTS ||--o{ ALUMNI_POST_COMMENTS : "has"
    USERS ||--o{ ALUMNI_POST_COMMENTS : "writes"

    USERS ||--o{ PROJECTS : "owns"
    PROJECTS ||--o{ PROJECT_LIKES : "liked via"
    USERS ||--o{ PROJECT_LIKES : "likes"
    PROJECTS ||--o{ PROJECT_ALUMNI_SUPPORTS : "supported by"
    USERS ||--o{ PROJECT_ALUMNI_SUPPORTS : "mentors or funds"

    USERS ||--o{ QUESTIONS : "asks"
    QUESTIONS ||--o{ QUESTION_UPVOTES : "upvoted via"
    USERS ||--o{ QUESTION_UPVOTES : "upvotes"
    QUESTIONS ||--o{ QUESTION_ANSWERS : "has"
    USERS ||--o{ QUESTION_ANSWERS : "answers"

    HACKATHONS ||--o{ HACKATHON_APPLICATIONS : "receives"
    USERS ||--o{ HACKATHON_APPLICATIONS : "submits"

    COMMUNITIES ||--o{ COMMUNITY_MEMBERS : "has"
    USERS ||--o{ COMMUNITY_MEMBERS : "joins"
    COMMUNITIES ||--o{ COMMUNITY_ANNOUNCEMENTS : "publishes"
    COMMUNITIES ||--o{ COMMUNITY_UPDATES : "broadcasts"
    COMMUNITY_UPDATES ||--o{ COMMUNITY_UPDATE_LIKES : "liked via"
    USERS ||--o{ COMMUNITY_UPDATE_LIKES : "likes"
    COMMUNITIES ||--o{ COMMUNITY_EVENTS : "organizes"
    COMMUNITY_EVENTS ||--o{ COMMUNITY_EVENT_REGISTRATIONS : "tracks"
    COMMUNITIES ||--o{ COMMUNITY_TASKS : "assigns"
    COMMUNITIES ||--o{ COMMUNITY_DISCUSSIONS : "logs"
    COMMUNITIES ||--o{ COMMUNITY_RESOURCES : "stores"
    COMMUNITIES ||--o{ COMMUNITY_MEETINGS : "schedules"
    COMMUNITIES ||--o{ COMMUNITY_ACTIVITY_LOGS : "audits"
```

---

## 5. REST API Specification

Base path: `/api/v1`. All JSON dates use ISO-8601 (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm:ssZ`).

### 5.1 Authentication & Onboarding (`/api/v1/auth`)

| Method | Endpoint | Purpose | Auth / Role | Request Body | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `POST` | `/auth/register` | Create account (`STUDENT`, `ALUMNI`, `COMMUNITY`) + profile/community record | Public | `{ name, email, password, confirmPassword, role, department, graduationYear, usn?, utm?: {utm_source, utm_medium, utm_campaign} }` | `201`: `{ accessToken, refreshToken, tokenType: "Bearer", expiresIn, user: UserProfileDto }` | `400` validation error (password < 8, mismatch, invalid email, 4-digit year); `409` duplicate email |
| `POST` | `/auth/login` | Authenticate user and issue JWT | Public | `{ email, password, role? }` | `200`: `{ accessToken, refreshToken, tokenType: "Bearer", expiresIn, user: UserProfileDto }` | `401` invalid credentials; `403` role mismatch (if `role` specified and differs) |
| `POST` | `/auth/refresh` | Exchange refresh token for new access token | Public | `{ refreshToken }` | `200`: `{ accessToken, expiresIn }` | `401` expired/revoked refresh token |
| `POST` | `/auth/logout` | Invalidate refresh token / add token JTI to revocation list | Authenticated | `{ refreshToken? }` | `204 No Content` | `401` unauthenticated |
| `GET` | `/auth/me` | Fetch current authenticated user profile | Authenticated | — | `200`: `UserProfileDto` | `401` invalid/expired JWT |

---

### 5.2 Users, Directories, Profiles & Professional Links

| Method | Endpoint | Purpose | Auth / Role | Params / Request Body | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `GET` | `/students` | List/filter students directory | `STUDENT`, `ALUMNI`, `COORDINATOR` | Query: `search`, `branch` (`All` or code/name), `year`, `lookingForTeam`, `page`, `size` | `200`: `Page<StudentSummaryDto>` (excludes current user if `excludeSelf=true`) | `403` if `COMMUNITY` |
| `GET` | `/students/{id}` | Get student detail profile (teammate card filtered by visibility & deadline) | Authenticated (All roles) | Path: `id` | `200`: `StudentDetailDto` | `404` student not found |
| `GET` | `/alumni` | List/filter alumni directory | `STUDENT`, `ALUMNI`, `COORDINATOR` | Query: `search`, `branch`, `page`, `size` | `200`: `Page<AlumniSummaryDto>` | `403` if `COMMUNITY` |
| `GET` | `/alumni/{id}` | Get alumni detail profile + their `alumniPosts` | Authenticated (All roles) | Path: `id` | `200`: `AlumniDetailDto` | `404` alumni not found |
| `PUT` | `/users/me/profile` | Update own student/alumni/coordinator profile (incl. avatar, skills, certs, exp, teammate search) | Authenticated (`STUDENT`, `ALUMNI`, `COORDINATOR`) | `UpdateProfileRequest` (role-validated: alumni require `jobRole` & `company`; student requires `name`, `email`, `usn` 5-20 chars, `bio >= 15`; teammate search requires future `teammateDeadline`) | `200`: `UserProfileDto` | `400` validation errors (invalid LinkedIn/GitHub/Portfolio URLs, expired deadline); `409` duplicate email |
| `PATCH` | `/users/me/professional-links` | Dedicated update for LinkedIn, GitHub, Portfolio, and Resume URL/metadata (`ProfessionalLinksSection`) | `STUDENT`, `ALUMNI`, `COORDINATOR` | `{ linkedinUrl, githubUrl, portfolioUrl, resumeUrl?, resumeName?, resumeSize? }` | `200`: `ProfessionalLinksDto` | `400` URL regex validation failure (`linkedin.com/in/`, `github.com/`) |
| `POST` | `/students/{id}/resume` | Upload student resume file (`PDF/DOC/DOCX <= 5 MB`) | `STUDENT` (owner only) | `multipart/form-data`: `file` | `200`: `{ resumeUrl, resumeName, resumeSize }` | `403` if not owner or if `ALUMNI`; `400` invalid MIME/ext or empty; `413` > 5 MB |
| `PATCH` | `/students/me/teammate-status` | Toggle `lookingForTeam` or update teammate request modal | `STUDENT` | `{ lookingForTeam, preferredTrack, teammateNote, teammateDeadline, teammateVisibility, teammateDepartments }` | `200`: `StudentDetailDto` | `400` past deadline or empty `teammateDepartments` when `DEPARTMENT` |

---

### 5.3 Peer & Mentor Connections (`/api/v1/connections`)

| Method | Endpoint | Purpose | Auth / Role | Params / Body | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `GET` | `/connections` | Get current user's connection map (`connected`, `pending`, `incoming`) + incoming requester cards | `STUDENT`, `ALUMNI`, `COORDINATOR` | Query: `status?` | `200`: `{ peerStatusMap: Map<UUID, string>, incomingRequests: ConnectionCardDto[] }` | `403` if `COMMUNITY` |
| `POST` | `/connections/requests/{targetUserId}` | Send connection request | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `targetUserId` | `201`: `{ targetUserId, status: "PENDING" }` | `400` self-request; `409` connection/request already exists |
| `POST` | `/connections/requests/{requesterId}/accept` | Accept incoming request | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `requesterId` | `200`: `{ targetUserId, status: "CONNECTED" }` | `404` no pending incoming request |
| `DELETE` | `/connections/{targetUserId}` | Cancel outgoing request, decline incoming request, or remove existing connection | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `targetUserId` | `204 No Content` | `404` relationship not found |

---

### 5.4 Campus Feed & Alumni Broadcast Posts (`/api/v1/feed`, `/api/v1/alumni-posts`)

| Method | Endpoint | Purpose | Auth / Role | Params / Body | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `GET` | `/feed` | Unified chronological Campus Feed (Projects, Alumni Posts, Q&A, plus Community Updates for non-alumni) | `STUDENT`, `COORDINATOR` (all); `ALUMNI` (excludes `community` items) | Query: `type` (`all\|alumni\|projects\|communities\|posts`), `tag`, `search`, `page`, `size` | `200`: `Page<FeedItemDto>` | `403` if `COMMUNITY` |
| `GET` | `/alumni-posts` | List alumni posts | `STUDENT`, `ALUMNI`, `COORDINATOR` | Query: `authorId?`, `tag?`, `page`, `size` | `200`: `Page<AlumniPostDto>` | `403` if `COMMUNITY` |
| `POST` | `/alumni-posts` | Publish an alumni broadcast post | `ALUMNI` | `{ title, content, category?, tags[], linkUrl?, schedule?, photoUrl?, videoUrl?, fileAttachment?: {name, size, url} }` | `201`: `AlumniPostDto` | `403` non-alumni; `400` missing title/content |
| `POST` | `/alumni-posts/{postId}/like` | Toggle like on an alumni post | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `postId` | `200`: `{ postId, likesCount, likedByCurrentUser }` | `404` post not found |
| `POST` | `/alumni-posts/{postId}/comments` | Add comment to an alumni post | `STUDENT`, `ALUMNI`, `COORDINATOR` | `{ text }` (min 2 chars) | `201`: `AlumniPostCommentDto` | `400` text < 2 chars; `404` post not found |
| `DELETE` | `/alumni-posts/{postId}/comments/{commentId}` | Delete a comment | Comment author OR Post author | Path: `postId`, `commentId` | `204 No Content` | `403` neither comment nor post owner; `404` not found |

---

### 5.5 Student Projects & Alumni Support (`/api/v1/projects`)

| Method | Endpoint | Purpose | Auth / Role | Params / Body | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `GET` | `/projects` | List/filter projects by domain | `STUDENT`, `ALUMNI`, `COORDINATOR` | Query: `domain`, `search`, `page`, `size` | `200`: `Page<ProjectDto>` | `403` if `COMMUNITY` |
| `GET` | `/projects/{id}` | Get full project detail | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `id` | `200`: `ProjectDto` | `404` not found |
| `POST` | `/projects` | Publish a new project | `STUDENT`, `ALUMNI`, `COORDINATOR` | `{ title, domain, summary, description, techStack[], githubUrl, deploymentUrl, thumbnailUrl?, videoUrl?, alumniSupport?: [{id?, name, roleType}] }` | `201`: `ProjectDto` | `400` field length or URL validation failure |
| `PUT` | `/projects/{id}` | Update own project | Owner only | Same as `POST /projects` | `200`: `ProjectDto` | `403` non-owner; `404` not found |
| `DELETE` | `/projects/{id}` | Delete own project | Owner only | Path: `id` | `204 No Content` | `403` non-owner; `404` not found |
| `POST` | `/projects/{id}/like` | Toggle like on a project | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `id` | `200`: `{ projectId, likesCount, likedByCurrentUser }` | `404` not found |
| `POST` | `/projects/{id}/alumni-support` | Join or change role on a project as alumni (`Mentored by`, `Guided by`, `Funded by`) | `ALUMNI` (non-owner) | `{ roleType }` | `200`: `ProjectAlumniSupportDto` | `403` non-alumni or project owner; `400` invalid `roleType` |
| `DELETE` | `/projects/{id}/alumni-support` | Leave project support list | `ALUMNI` | Path: `id` | `204 No Content` | `404` support entry not found |

---

### 5.6 Campus Communities — Public Directory (`/api/v1/communities`)

| Method | Endpoint | Purpose | Auth / Role | Params / Body | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `GET` | `/communities` | List communities with category filter & current user's membership flag (`joined`/`pending`) | `STUDENT`, `COORDINATOR` | Query: `category?` | `200`: `CommunitySummaryDto[]` | `403` if `ALUMNI` or `COMMUNITY` |
| `GET` | `/communities/{id}` | Get community detail, organizers, and upcoming events | `STUDENT`, `COORDINATOR` | Path: `id` | `200`: `CommunityDetailDto` | `403` if `ALUMNI` or `COMMUNITY`; `404` not found |
| `POST` | `/communities/{id}/join` | Request to join / join community | `STUDENT`, `COORDINATOR` | `{ message? }` | `200`: `{ communityId, membershipStatus, membersCount }` | `409` already member/pending; `403` if `ALUMNI` |
| `DELETE` | `/communities/{id}/leave` | Leave community / withdraw join request | `STUDENT`, `COORDINATOR` | Path: `id` | `200`: `{ communityId, membershipStatus: "NONE", membersCount }` | `404` not a member |
| `GET` | `/community-updates` | List public community updates | `STUDENT`, `COORDINATOR` | Query: `communityId?` | `200`: `CommunityUpdateDto[]` | `403` if `ALUMNI` |
| `POST` | `/community-updates/{id}/like` | Toggle like on a community update | `STUDENT`, `COORDINATOR` | Path: `id` | `200`: `{ updateId, likesCount, likedByCurrentUser }` | `404` not found |

---

### 5.7 Community Management Dashboard (`/api/v1/community-dashboard`)

*All endpoints below require `ROLE_COMMUNITY` and automatically resolve the community owned by `currentUser.id`.*

| Method | Endpoint | Purpose | Request Body / Params | Response (`2xx`) |
|---|---|---|---|---|
| `PUT` | `/community-dashboard/profile` | Update community profile (`name`, `category`, `location`, `meetingSchedule`, `bio`) | `{ name, category, location, meetingSchedule, bio }` | `200`: `CommunityDetailDto` |
| `GET` | `/community-dashboard/overview` | Aggregated KPIs, upcoming events, pending tasks, recent announcements & activity log | — | `200`: `CommunityOverviewDto` |
| `GET` | `/community-dashboard/analytics` | Engagement avg, attendance rate, task completion rate, query resolution rate, breakdowns | — | `200`: `CommunityAnalyticsDto` |
| `GET` | `/community-dashboard/activity-log` | Filter/search audit trail | Query: `category?`, `search?` | `200`: `CommunityActivityLogDto[]` |
| `GET` / `POST` | `/community-dashboard/members` | List/add roster members | `{ name, email, department, year, role, responsibility, status }` | `200` / `201`: `CommunityMemberDto` |
| `PUT` / `DELETE` | `/community-dashboard/members/{memberId}` | Update member role/status or remove from roster | `{ name, email, department, year, role, responsibility, status }` | `200` / `204` |
| `GET` | `/community-dashboard/join-requests` | List pending `PENDING_JOIN` requests | — | `200`: `JoinRequestDto[]` |
| `POST` | `/community-dashboard/join-requests/{reqId}/approve` | Approve join request and assign role | `{ assignedRole }` | `200`: `CommunityMemberDto` |
| `POST` | `/community-dashboard/join-requests/{reqId}/decline` | Decline join request | — | `204 No Content` |
| `GET` / `POST` | `/community-dashboard/announcements` | List or create announcement (`Published`/`Scheduled`/`Draft`) | `{ title, content, audience, status, scheduledFor?, pinned }` | `200` / `201`: `AnnouncementDto` |
| `PUT` / `DELETE` | `/community-dashboard/announcements/{annId}` | Edit or delete announcement | Same as POST | `200` / `204` |
| `GET` / `POST` | `/community-dashboard/events` | List or create community event | `{ title, date, time, venue, capacity, description, status }` | `200` / `201`: `CommunityEventDto` |
| `PUT` / `DELETE` | `/community-dashboard/events/{eventId}` | Edit or delete event | Same as POST | `200` / `204` |
| `POST` | `/community-dashboard/events/{eventId}/registrations` | Register attendee for event | `{ memberName, email }` | `201`: `EventRegistrationDto` (409 if full/duplicate) |
| `PATCH` | `/community-dashboard/events/{eventId}/registrations/{regId}` | Update attendance (`Registered`, `Checked In`, `Absent`) | `{ status }` | `200`: `EventRegistrationDto` |
| `GET` / `POST` | `/community-dashboard/tasks` | List (`?status=`) or create task | `{ title, assignee, priority, deadline, status, notes? }` | `200` / `201`: `CommunityTaskDto` |
| `PUT` / `PATCH` / `DELETE` | `/community-dashboard/tasks/{taskId}` | Edit task, update status, or delete | Same / `{ status }` | `200` / `204` |
| `GET` / `POST` | `/community-dashboard/discussions` | List (`?type=&status=`) or log query/feedback | `{ author?, authorRole?, type, subject, message }` | `200` / `201`: `CommunityDiscussionDto` |
| `PATCH` | `/community-dashboard/discussions/{discId}` | Update status or post official reply & resolve | `{ status?, reply? }` | `200`: `CommunityDiscussionDto` |
| `GET` / `POST` | `/community-dashboard/resources` | List (`?category=&search=`) or upload/link resource | `{ title, category, fileName, fileSize, url, description? }` | `200` / `201`: `CommunityResourceDto` |
| `DELETE` | `/community-dashboard/resources/{resId}` | Remove resource | — | `204 No Content` |
| `GET` / `POST` | `/community-dashboard/meetings` | List or schedule meeting | `{ title, date, time, location, status, attendeesCount, agenda[], minutes?, decisions[] }` | `200` / `201`: `CommunityMeetingDto` |
| `PUT` / `DELETE` | `/community-dashboard/meetings/{mtgId}` | Update agenda/minutes/decisions or cancel meeting | Same as POST | `200` / `204` |

---

### 5.8 Campus Q&A Forum (`/api/v1/questions`)

| Method | Endpoint | Purpose | Auth / Role | Request Body / Params | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `GET` | `/questions` | List/filter questions with nested answers | `STUDENT`, `ALUMNI`, `COORDINATOR` | Query: `tag?`, `search?`, `page`, `size` | `200`: `Page<QuestionDto>` | `403` if `COMMUNITY` |
| `POST` | `/questions` | Post a new question | `STUDENT`, `COORDINATOR` (**NOT `ALUMNI`**) | `{ title, tag, body }` (`title >= 10`, `body >= 20`) | `201`: `QuestionDto` | `403` if `ALUMNI` or `COMMUNITY`; `400` length validation |
| `POST` | `/questions/{id}/upvote` | Toggle upvote on a question | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `id` | `200`: `{ questionId, upvotes, upvotedByCurrentUser }` | `404` not found |
| `POST` | `/questions/{id}/answers` | Submit an answer to a question | `STUDENT`, `ALUMNI`, `COORDINATOR` | `{ body }` (`>= 10` chars) | `201`: `QuestionAnswerDto` | `400` body < 10 chars; `404` not found |

---

### 5.9 Hackathons & Team Applications (`/api/v1/hackathons`, `/api/v1/hackathon-applications`)

| Method | Endpoint | Purpose | Auth / Role | Request Body / Params | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `GET` | `/hackathons` | List campus hackathons | `STUDENT`, `COORDINATOR` | — | `200`: `HackathonDto[]` | `403` if `ALUMNI` or `COMMUNITY` |
| `GET` | `/hackathons/{id}` | Get hackathon detail (tracks, eligibility, schedule, sponsors) | `STUDENT`, `COORDINATOR` | Path: `id` | `200`: `HackathonDto` | `403` if `ALUMNI`; `404` not found |
| `POST` / `PUT` / `DELETE` | `/hackathons` | Create/update/delete official campus hackathons | `COORDINATOR` | `HackathonRequestDto` | `201` / `200` / `204` | `403` non-coordinator |
| `GET` | `/hackathon-applications` | List applications filtered by `canViewScopedPost` visibility rules | `STUDENT`, `COORDINATOR` | Query: `hackathonId?` | `200`: `HackathonApplicationDto[]` | `403` if `ALUMNI` or `COMMUNITY` |
| `POST` | `/hackathon-applications` | Submit a team application | `STUDENT` | `{ hackathonId?, hackathonTitle, hackathonUrl?, teamFinderDeadline, otherInfo?, teamName, leadName, leadEmail, domain, projectType, memberCount (2..4), pitch (>=20), visibility, targetDepartments[] }` | `201`: `HackathonApplicationDto` | `400` validation (`memberCount` outside 2–4, `DEPARTMENT` without departments, invalid URL) |
| `PATCH` | `/hackathon-applications/{id}/status` | Approve or reject team application | `COORDINATOR` | `{ status: "ACCEPTED" \| "REJECTED" }` | `200`: `HackathonApplicationDto` | `403` non-coordinator; `404` not found |
| `DELETE` | `/hackathon-applications/{id}` | Delete own application | `STUDENT` (owner only) | Path: `id` | `204 No Content` | `403` non-owner; `404` not found |

---

### 5.10 Direct Messaging (`/api/v1/messages`)

| Method | Endpoint | Purpose | Auth / Role | Params / Body | Response (`2xx`) | Error Scenarios |
|---|---|---|---|---|---|---|
| `GET` | `/messages/contacts` | List reachable contacts (`STUDENT`, `ALUMNI`) sorted by latest message timestamp | `STUDENT`, `ALUMNI`, `COORDINATOR` | Query: `role?` (`all\|student\|alumni`), `search?` | `200`: `MessageContactDto[]` | `403` if `COMMUNITY` |
| `GET` | `/messages/threads/{peerId}` | Fetch conversation messages with `peerId` | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `peerId` | `200`: `DirectMessageDto[]` | `404` peer not found |
| `POST` | `/messages` | Send direct message | `STUDENT`, `ALUMNI`, `COORDINATOR` | `{ recipientId, text }` | `201`: `DirectMessageDto` | `400` empty text or self-message; `404` recipient not found |
| `DELETE` | `/messages/{messageId}` | Delete own message | Sender only | Path: `messageId` | `204 No Content` | `403` not sender; `404` not found |
| `DELETE` | `/messages/threads/{peerId}` | Clear conversation history for current user | `STUDENT`, `ALUMNI`, `COORDINATOR` | Path: `peerId` | `204 No Content` | — |

---

### 5.11 Notifications, Global Search & File Upload

| Method | Endpoint | Purpose | Auth / Role | Params / Body | Response (`2xx`) |
|---|---|---|---|---|---|
| `GET` | `/notifications` | Get user's role-filtered notifications + `unreadCount` | Authenticated (All) | Query: `filter?` (`all\|unread\|connections\|messages\|activity\|events\|announcements`) | `200`: `{ unreadCount, items: NotificationDto[] }` |
| `PATCH` | `/notifications/{id}/read` | Mark read or toggle read state | Owner only | `{ read?: boolean }` | `200`: `NotificationDto` |
| `PATCH` | `/notifications/read-all` | Mark all notifications as read | Authenticated (All) | — | `204 No Content` |
| `DELETE` | `/notifications/{id}` | Delete single notification | Owner only | Path: `id` | `204 No Content` |
| `GET` | `/search` | Global `SiteSearch` across Alumni, Students, Projects, Q&A, plus Communities & Hackathons for non-alumni (max 10) | `STUDENT`, `ALUMNI`, `COORDINATOR` | Query: `q` | `200`: `SearchResultDto[]` (`{ id, category, title, subtitle, to }`) |
| `GET` | `/meta/branches` | Return the 13 `CAMPUS_BRANCHES` definitions | Public | — | `200`: `BranchDto[]` |
| `POST` | `/files/upload` | Upload avatar/screenshot (`<= 5 MB`), demo video (`<= 25 MB`), alumni attachment, or community resource (`<= 2 MB`) | Authenticated | `multipart/form-data`: `file`, `category` (`AVATAR\|PROJECT_IMAGE\|PROJECT_VIDEO\|POST_MEDIA\|COMMUNITY_RESOURCE`) | `201`: `{ url, fileName, fileSize, mimeType }` |

---

## 6. Authentication & Security Architecture

### 6.1 Registration & Login Workflows
- **Registration (`POST /api/v1/auth/register`)**:
  1. Validate `name` (>= 2 chars), `email` (valid format, unique), `password` (>= 8 chars, matches `confirmPassword`), `graduationYear` (4 digits), `department` (valid branch), `role` (`STUDENT | ALUMNI | COMMUNITY`).
  2. Hash password using `BCryptPasswordEncoder` (strength >= 10).
  3. Persist `User` (including optional UTM attribution fields `utm_source`, `utm_medium`, `utm_campaign`) and atomically initialize the role-specific record (`StudentProfile`, `AlumniProfile`, or `Community` + initial member entry).
  4. Issue JWT Access Token + Refresh Token.
- **Login (`POST /api/v1/auth/login`)**:
  1. Authenticate `email` + `password` via Spring Security `AuthenticationManager`.
  2. If an optional `role` selector is passed from `LoginPage`, verify `user.role == requestedRole` (or return `403` with a clear mismatch message).
  3. Return JWT Access Token, Refresh Token, and hydrated `UserProfileDto`.

### 6.2 JWT & Session Handling
- **Access Token**: Short-lived (e.g., `15–60 min`) signed HS256/RS256 JWT containing claims: `sub` (`user.id`), `email`, `role` (`ROLE_STUDENT`, `ROLE_ALUMNI`, `ROLE_COMMUNITY`, `ROLE_COORDINATOR`), `jti`, `iat`, `exp`.
- **Refresh Token**: Long-lived (e.g., `7 days`), stored hashed in `refresh_tokens` table (or Redis) to support rotation and explicit logout revocation.
- **Stateless Security**: `SessionCreationPolicy.STATELESS` with `JwtAuthenticationFilter` running before `UsernamePasswordAuthenticationFilter`.

### 6.3 Public vs. Protected Endpoints
- **Public**: `POST /api/v1/auth/login`, `POST /api/v1/auth/register`, `POST /api/v1/auth/refresh`, `GET /api/v1/meta/branches`, `GET /swagger-ui/**`, `GET /v3/api-docs/**`, public read access to `/uploads/**` (or signed download endpoints).
- **Protected**: All other `/api/v1/**` endpoints require valid JWT. Method-level `@PreAuthorize` enforces role & ownership guards.

### 6.4 Input Validation & Exception Handling
- **Bean Validation**: JSR-380 (`@NotBlank`, `@Email`, `@Size`, `@Min(2)`, `@Max(4)`, `@Pattern`) on all request DTOs, plus custom validators mirroring `src/utils/professionalLinks.js`:
  - `linkedinUrl`: HTTP/HTTPS URL whose host is `linkedin.com` or `*.linkedin.com` and path matches `^/(in|pub)/[^/\s]+`.
  - `githubUrl`: HTTP/HTTPS URL whose host is `github.com` or `*.github.com` and non-root path.
  - `portfolioUrl` / `resumeUrl` / `videoUrl`: Valid HTTP/HTTPS URL with valid hostname.
- **Global Exception Handler (`@RestControllerAdvice`)**: Normalizes all errors (`MethodArgumentNotValidException`, `AccessDeniedException`, `EntityNotFoundException`, `MaxUploadSizeExceededException`, `ConflictException`) into a single JSON structure with field-level `fieldErrors` map so the frontend can focus the offending input and trigger `ToastContext`.

### 6.5 Security Considerations
- **IDOR Prevention**: Never trust client-supplied `ownerId`, `authorId`, `senderId`, or `submittedById`; always derive the acting user from `SecurityContextHolder`.
- **File Upload Safety**: Validate magic bytes/MIME types server-side (not just file extensions), enforce size caps (`5 MB` images/resumes, `25 MB` project videos, `2 MB` community resources), store outside the webroot or in S3/MinIO with randomized UUID filenames, and serve with `Content-Disposition` / `X-Content-Type-Options: nosniff`.
- **CORS**: Explicit allowlist (`http://localhost:5173` in dev, deployed domain in prod) with `Authorization`, `Content-Type` headers and `GET, POST, PUT, PATCH, DELETE, OPTIONS` methods.

---

## 7. Backend Business Logic & Workflows

1. **Scoped Audience Visibility (`canViewScopedPost`)**:
   - Applies to **Student Teammate Requests** (`GET /students`, `GET /students/{id}`) and **Hackathon Applications** (`GET /hackathon-applications`).
   - Rules evaluated server-side before returning records:
     1. `PUBLIC` → visible to all permitted roles.
     2. `COORDINATOR` or record owner → always visible.
     3. `CONNECTIONS` → visible only if a `CONNECTED` row exists in `connections` between `currentUser.id` and `ownerId`.
     4. `DEPARTMENT` → visible if `currentUser.department` matches any branch in `targetDepartments` (matching both branch code like `CS&E` and full name like `Computer Science & Engineering`, mirroring `matchesBranch()` in `mockData.js`).
   - **Auto-Expiry**: Student teammate requests are only returned/flagged active when `lookingForTeam == true` AND `teammateDeadline >= LocalDate.now(ZoneId.of("Asia/Kolkata"))`.

2. **Event-Driven Notification Dispatch**:
   - Triggered asynchronously (`@Async` or Spring `ApplicationEventPublisher`) on mutations, matching `AppDataContext.jsx`:
     - Connection request sent → `CONNECTION_REQUEST` to target user.
     - Connection accepted → `CONNECTION_ACCEPTED` to requester + marks original `CONNECTION_REQUEST` notification as `is_read = true`.
     - Connection declined/removed → removes related `CONNECTION_REQUEST` notification.
     - Direct message sent → `MESSAGE` to recipient (`targetUrl: /messages?to={senderId}`).
     - Alumni post published → `OPPORTUNITY` (if tags contain `intern`/`job`/`referral` or category contains `hiring`) or `ANNOUNCEMENT` to all `STUDENT` users.
     - Alumni post liked / commented → `ENGAGEMENT` to post author (if actor != author).
     - Project published → `PROJECT_INTERACTION` to credited alumni (`Credited on "..."`) and general `PROJECT_INTERACTION` to students & remaining alumni.
     - Project liked → `ENGAGEMENT` to project owner.
     - Alumni joins project support → `PROJECT_INTERACTION` to project owner.
     - Question asked → `ENGAGEMENT` to all `ALUMNI` users.
     - Question answered → `ENGAGEMENT` to question author.
     - Hackathon application submitted → `HACKATHON_EVENT` to all `STUDENT` users (**never** to `ALUMNI`).
     - Community join requested → `COMMUNITY_JOIN_REQUEST` to the target `COMMUNITY` owner account.
     - Community announcement published → creates `CommunityUpdate` + sends `ANNOUNCEMENT` to `STUDENT` users.
   - **Role Filtering**: `GET /notifications` additionally filters out `HACKATHON_EVENT` and `/communities` items for `ALUMNI`, and restricts `COMMUNITY` accounts to their own `communityId`.

3. **Community Join & Dashboard Synchronization**:
   - Unifies the current frontend split between `CommunitiesPage` (`communities`) and `CommunityDashboard` (`community_members`):
     - When a student calls `POST /communities/{id}/join`, create a `CommunityMember` row with `status = PENDING_JOIN` (or `ACTIVE` if auto-approve policy is chosen, though `CommunityDashboard` explicitly has an Approve/Decline queue!).
     - When `COMMUNITY` approves a join request (`POST /community-dashboard/join-requests/{reqId}/approve`), update `status = ACTIVE`, set `joined_at`, increment `communities.members_count`, and write a `CommunityActivityLog` entry.
     - When a student leaves (`DELETE /communities/{id}/leave`), remove or mark `LEFT`, decrement `members_count`, and log activity.
     - Every mutation inside `/community-dashboard/**` runs inside a `@Transactional` service method that atomically appends a `CommunityActivityLog` entry.

4. **Community Analytics Calculation**:
   - Computed dynamically by `CommunityDashboardService.getAnalytics(communityId)` from live tables:
     - `avgEngagement`: average of `community_members.engagement_score`
     - `attendanceRate`: `(count of CHECKED_IN registrations / total registrations) * 100`
     - `taskCompletionRate`: `(count of COMPLETED tasks / total tasks) * 100`
     - `queryResolutionRate`: `(count of RESOLVED discussions / total discussions) * 100`
     - Per-member engagement bars, per-event registration capacity ratios, and task status breakdowns.

5. **Unified Campus Feed Aggregation**:
   - `FeedService` merges `Project`, `AlumniPost`, `Question`, and (for non-`ALUMNI`) `CommunityUpdate` projections into a normalized `FeedItemDto` sorted descending by `createdAt` / `updatedAt`, supporting tab, tag, and keyword search filters.

6. **Idempotent Likes & Upvotes**:
   - `alumni_post_likes`, `project_likes`, `community_update_likes`, and `question_upvotes` enforce 1 vote per user via composite primary keys and toggle atomically while updating denormalized counters (`likes_count`, `upvotes_count`).

---

## 8. Recommended Backend Architecture

### 8.1 Technology Stack
- **Language & Runtime**: Java 17 (LTS)
- **Framework**: Spring Boot 3.3.x
- **Modules**: Spring Web, Spring Data JPA (Hibernate 6), Spring Security, Spring Validation (`jakarta.validation`)
- **Database**: PostgreSQL 15+ (with Flyway or Liquibase for schema migrations & mock seed data loading)
- **Authentication**: `io.jsonwebtoken:jjwt` (JWT) + BCrypt
- **Build & Boilerplate**: Maven, Lombok, MapStruct
- **API Docs**: `springdoc-openapi-starter-webmvc-ui` (Swagger UI)

### 8.2 Layered Architecture (`Controller → Service → Repository → Database`)
- **Controller Layer (`*.controller`)**: Handles HTTP routing, request DTO deserialization, `@Valid` Bean Validation, `@PreAuthorize` role annotations, and returns `ResponseEntity<ApiResponse>`. Contains zero business logic.
- **Service Layer (`*.service`)**: Owns `@Transactional` boundaries, ownership checks, visibility scoping, notification event publishing, analytics aggregation, and MapStruct DTO ↔ Entity mapping.
- **Repository Layer (`*.repository`)**: `JpaRepository` & `JpaSpecificationExecutor` interfaces for PostgreSQL queries, pagination (`Pageable`), and dynamic filtering.
- **Security & Config Layer (`*.security`, `*.config`)**: `SecurityFilterChain`, `JwtAuthenticationFilter`, `JwtTokenProvider`, `CorsConfigurationSource`, `WebMvcConfigurer` (file serving), `OpenApiConfig`.

### 8.3 Suggested Maven Package Structure

```text
com.vistara.backend
├── VistaraBackendApplication.java
├── config/
│   ├── CorsConfig.java
│   ├── OpenApiConfig.java
│   ├── AsyncConfig.java
│   └── FileStorageProperties.java
├── security/
│   ├── SecurityConfig.java
│   ├── JwtTokenProvider.java
│   ├── JwtAuthenticationFilter.java
│   └── UserPrincipal.java
├── exception/
│   ├── GlobalExceptionHandler.java
│   ├── ApiErrorResponse.java
│   ├── ResourceNotFoundException.java
│   ├── ForbiddenActionException.java
│   └── ConflictException.java
├── auth/
│   ├── AuthController.java
│   ├── AuthService.java
│   └── dto/ (LoginRequest, RegisterRequest, AuthResponse)
├── user/
│   ├── User.java, StudentProfile.java, StudentCertificate.java, StudentExperience.java, AlumniProfile.java
│   ├── UserRepository.java, StudentProfileRepository.java, AlumniProfileRepository.java
│   ├── ProfileController.java, DirectoryController.java
│   ├── ProfileService.java, DirectoryService.java
│   └── validation/ (LinkedInUrl, GitHubUrl validators)
├── connection/
│   ├── Connection.java, ConnectionRepository.java, ConnectionService.java, ConnectionController.java
├── feed/
│   ├── AlumniPost.java, AlumniPostLike.java, AlumniPostComment.java
│   ├── FeedController.java, AlumniPostController.java, FeedService.java, AlumniPostService.java
├── project/
│   ├── Project.java, ProjectLike.java, ProjectAlumniSupport.java
│   ├── ProjectRepository.java, ProjectService.java, ProjectController.java
├── community/
│   ├── Community.java, CommunityMember.java, CommunityAnnouncement.java, CommunityUpdate.java
│   ├── CommunityEvent.java, CommunityEventRegistration.java, CommunityTask.java
│   ├── CommunityDiscussion.java, CommunityResource.java, CommunityMeeting.java, CommunityActivityLog.java
│   ├── CommunityController.java (public directory)
│   ├── CommunityDashboardController.java (community admin workspace)
│   └── CommunityService.java, CommunityDashboardService.java
├── question/
│   ├── Question.java, QuestionUpvote.java, QuestionAnswer.java
│   ├── QuestionRepository.java, QuestionService.java, QuestionController.java
├── hackathon/
│   ├── Hackathon.java, HackathonApplication.java
│   ├── HackathonRepository.java, HackathonApplicationRepository.java
│   ├── HackathonController.java, HackathonService.java
├── message/
│   ├── DirectMessage.java, DirectMessageRepository.java, MessageService.java, MessageController.java
├── notification/
│   ├── Notification.java, NotificationRepository.java, NotificationService.java, NotificationController.java
│   └── events/ (Spring Domain Events & NotificationEventListener)
├── search/
│   ├── SearchController.java, SearchService.java
└── storage/
    ├── FileStorageService.java, FileController.java
```

---

## 9. Frontend & Backend Integration Guide

### 9.1 Environment Variables
- **Frontend (`.env` in Vite root)**:
  - `VITE_API_BASE_URL=http://localhost:8080/api/v1`
- **Backend (`application.yml` / environment)**:
  - `SPRING_DATASOURCE_URL=jdbc:postgresql://localhost:5432/vistara`
  - `SPRING_DATASOURCE_USERNAME=vistara_app`
  - `SPRING_DATASOURCE_PASSWORD=...`
  - `APP_JWT_SECRET=...` (256-bit+ Base64 secret)
  - `APP_CORS_ALLOWED_ORIGINS=http://localhost:5173`
  - `APP_STORAGE_LOCAL_DIR=./uploads` (or S3 bucket credentials)

### 9.2 Auth Token Handling & HTTP Client
- Create a centralized API wrapper (`src/services/apiClient.js`) used by `AppDataContext.jsx` and `useCommunityDashboard.js`.
- Store `accessToken` and `refreshToken` (or `accessToken` in memory + `refreshToken` in `HttpOnly` cookie / `localStorage`) and attach `Authorization: Bearer <token>` on every request.
- On `401 Unauthorized`: attempt silent `POST /auth/refresh`; if refresh fails, clear `vistara-current-user` and redirect to `/login`.

### 9.3 Standard Error Response Structure
The backend should return consistent JSON errors so existing `ToastContext` and field-level `errors` maps can render them directly:
```json
{
  "timestamp": "2026-12-12T17:30:00Z",
  "status": 400,
  "error": "Validation Failed",
  "message": "Check the highlighted fields and try again.",
  "path": "/api/v1/users/me/profile",
  "fieldErrors": {
    "linkedinUrl": "Enter a valid LinkedIn profile URL containing linkedin.com/in/.",
    "teammateDeadline": "Deadline must be today or a future date."
  }
}
```

### 9.4 Pagination, Filtering & Sorting
- **Directories (`/students`, `/alumni`), Feed (`/feed`), Projects (`/projects`), Q&A (`/questions`)**: Support Spring Data `Pageable` (`?page=0&size=20&sort=updatedAt,desc`).
- **Filtering Query Params**:
  - `/students`: `search`, `branch` (supports both branch code e.g. `CS&E` and full name), `year`, `lookingForTeam`
  - `/alumni`: `search`, `branch`
  - `/feed`: `type` (`all|alumni|projects|communities|posts`), `tag`, `search`
  - `/projects`: `domain`
  - `/questions`: `tag`
  - `/communities`: `category`
  - `/notifications`: `filter` (`all|unread|connections|messages|activity|events|announcements`)

### 9.5 File & Media Upload Strategy
Currently, the frontend reads files via `FileReader.readAsDataURL(...)` and embeds multi-MB base64 strings directly into state. During integration:
1. Upload the file first via `POST /api/v1/files/upload` (or `POST /api/v1/students/{id}/resume` for resumes) using `FormData` (`multipart/form-data`) with upload progress (`XMLHttpRequest` / `axios.onUploadProgress` to feed the existing `ProfessionalLinksSection` progress bar!).
2. Receive `{ url, fileName, fileSize }` from the backend and store the returned URL string in the entity payload (`avatar`, `thumbnail`, `videoUrl`, `photoUrl`, `fileAttachment`, `resumeUrl`, `resources[].url`).

### 9.6 Frontend Component → Backend API Mapping

| Existing Frontend File | Backend Endpoints Consumed |
|---|---|
| `LoginPage.jsx` | `POST /auth/login` |
| `RegisterPage.jsx` | `POST /auth/register`, `GET /meta/branches` |
| `HomePage.jsx` | `GET /feed`, `POST /alumni-posts`, `POST /community-updates/{id}/like`, `POST /questions/{id}/upvote` |
| `AlumniPostInteractions.jsx` | `POST /alumni-posts/{id}/like`, `POST /alumni-posts/{id}/comments`, `DELETE /alumni-posts/{id}/comments/{cid}` |
| `AlumniPage.jsx` | `GET /alumni`, `POST /connections/requests/{id}`, `POST /connections/requests/{id}/accept`, `DELETE /connections/{id}` |
| `StudentsPage.jsx` | `GET /students`, `POST /connections/requests/{id}`, `POST /connections/requests/{id}/accept`, `DELETE /connections/{id}` |
| `ProfileDetailPage.jsx` | `GET /alumni/{id}`, `GET /students/{id}` |
| `MyProfilePage.jsx` | `GET /auth/me`, `PUT /users/me/profile`, `PATCH /students/me/teammate-status`, `POST /students/{id}/resume`, `POST /alumni-posts`, `POST /files/upload` |
| `ProfessionalLinksSection.jsx` | `PATCH /users/me/professional-links`, `POST /students/{id}/resume` |
| `CommunitiesPage.jsx` & `CommunityDetailPage.jsx` | `GET /communities`, `GET /communities/{id}`, `POST /communities/{id}/join`, `DELETE /communities/{id}/leave` |
| `CommunityDashboard.jsx` & subcomponents | All `/community-dashboard/**` endpoints + `POST /files/upload` |
| `ProjectsPage.jsx` & `ProjectDetailPage.jsx` | `GET /projects`, `GET /projects/{id}`, `POST /projects`, `PUT /projects/{id}`, `DELETE /projects/{id}`, `POST /files/upload` |
| `ProjectLikeButton.jsx` | `POST /projects/{id}/like` |
| `ProjectAlumniSupport.jsx` | `POST /projects/{id}/alumni-support`, `DELETE /projects/{id}/alumni-support` |
| `QuestionsPage.jsx` | `GET /questions`, `POST /questions`, `POST /questions/{id}/upvote`, `POST /questions/{id}/answers` |
| `HackathonsPage.jsx` & `HackathonDetailPage.jsx` | `GET /hackathons`, `GET /hackathons/{id}`, `GET /hackathon-applications`, `POST /hackathon-applications`, `PATCH /hackathon-applications/{id}/status`, `DELETE /hackathon-applications/{id}` |
| `MessagesPage.jsx` | `GET /messages/contacts`, `GET /messages/threads/{peerId}`, `POST /messages`, `DELETE /messages/{msgId}`, `DELETE /messages/threads/{peerId}` |
| `NotificationBell.jsx` & `NotificationsPage.jsx` | `GET /connections`, `POST /connections/requests/{id}/accept`, `DELETE /connections/{id}`, `GET /notifications`, `PATCH /notifications/{id}/read`, `PATCH /notifications/read-all`, `DELETE /notifications/{id}` |
| `SiteSearch.jsx` | `GET /search?q=...` |

---

## 10. Architecture & Workflow Diagrams

### 10.1 High-Level Backend Architecture

```mermaid
flowchart LR
    Client["React + Vite Frontend<br/>(AppDataContext / API Client)"]
    CORS["CORS & Security Filter Chain<br/>(JwtAuthenticationFilter)"]
    Ctrl["REST Controllers<br/>(/api/v1/** + Bean Validation)"]
    Svc["Service Layer<br/>(Business Logic, RBAC, Visibility Scoping)"]
    Evt["Spring ApplicationEvents<br/>(Async Notification Dispatcher)"]
    Repo["Spring Data JPA Repositories"]
    DB[("PostgreSQL Database")]
    Store[("Media / File Storage<br/>(Local Volume or S3/MinIO)")]

    Client -->|"HTTPS + Bearer JWT"| CORS
    CORS --> Ctrl
    Ctrl --> Svc
    Svc --> Repo
    Repo --> DB
    Svc --> Store
    Svc --> Evt
    Evt --> Repo
```

### 10.2 Authentication & JWT Workflow

```mermaid
sequenceDiagram
    actor User
    participant FE as React Frontend
    participant Auth as AuthController / AuthService
    participant Sec as SecurityFilterChain / JwtProvider
    participant DB as PostgreSQL

    User->>FE: Submit Login (email, password, role)
    FE->>Auth: POST /api/v1/auth/login
    Auth->>DB: Load User by email
    DB-->>Auth: User (passwordHash, role)
    Auth->>Auth: Verify BCrypt password & role match
    Auth-->>FE: 200 OK { accessToken, refreshToken, user }
    FE->>FE: Store tokens & hydrate currentUser

    User->>FE: Navigate to /projects
    FE->>Sec: GET /api/v1/projects (Authorization: Bearer JWT)
    Sec->>Sec: Validate signature, expiry & extract ROLE_*
    Sec->>Auth: Forward authenticated SecurityContext
    Auth-->>FE: 200 OK Page<ProjectDto>
```

### 10.3 Connection Request & Notification Workflow

```mermaid
sequenceDiagram
    actor Student
    actor Alumni
    participant Conn as ConnectionService
    participant Notif as NotificationService
    participant DB as PostgreSQL

    Student->>Conn: POST /connections/requests/{alumniId}
    Conn->>DB: Insert Connection(requester=Student, recipient=Alumni, status=PENDING)
    Conn->>Notif: Publish ConnectionRequestedEvent
    Notif->>DB: Insert Notification(type=CONNECTION_REQUEST, recipient=Alumni, read=false)

    Alumni->>Conn: POST /connections/requests/{studentId}/accept
    Conn->>DB: Update Connection(status=CONNECTED)
    Conn->>Notif: Mark CONNECTION_REQUEST notification read & notify Student
    Notif->>DB: Insert Notification(type=CONNECTION_ACCEPTED, recipient=Student)
```

### 10.4 Community Join Request, Dashboard Approval & Announcement Broadcast

```mermaid
sequenceDiagram
    actor Student
    actor CommunityAdmin as Community Account
    participant Comm as CommunityService
    participant Dash as CommunityDashboardService
    participant DB as PostgreSQL

    Student->>Comm: POST /communities/{id}/join
    Comm->>DB: Insert CommunityMember(status=PENDING_JOIN)
    Comm->>DB: Insert Notification(COMMUNITY_JOIN_REQUEST -> CommunityAdmin)

    CommunityAdmin->>Dash: POST /community-dashboard/join-requests/{reqId}/approve
    Dash->>DB: Update CommunityMember(status=ACTIVE, role=assignedRole)
    Dash->>DB: Increment Community.members_count & Insert CommunityActivityLog

    CommunityAdmin->>Dash: POST /community-dashboard/announcements (status=Published)
    Dash->>DB: Insert CommunityAnnouncement + CommunityUpdate + CommunityActivityLog
    Dash->>DB: Fan out Notification(ANNOUNCEMENT) to Student users
```

### 10.5 Hackathon Application, Scoped Visibility & Coordinator Review

```mermaid
flowchart TD
    Submit["Student submits Hackathon Application<br/>(visibility: PUBLIC | CONNECTIONS | DEPARTMENT)"]
    Save["Persist HackathonApplication (status=PENDING)<br/>+ Notify Students (HACKATHON_EVENT)"]
    Query["GET /hackathon-applications"]
    CheckRole{"Viewer Role?"}
    CoordView["COORDINATOR: View All Applications<br/>+ Accept / Reject Controls"]
    ScopeCheck{"Application Visibility?"}
    Allow["Visible to Viewer"]
    ConnCheck{"Connected to Lead?"}
    DeptCheck{"Department matches<br/>targetDepartments?"}
    Hide["Filtered Out"]

    Submit --> Save --> Query --> CheckRole
    CheckRole -->|"COORDINATOR"| CoordView
    CheckRole -->|"STUDENT"| ScopeCheck
    ScopeCheck -->|"PUBLIC or Owner"| Allow
    ScopeCheck -->|"CONNECTIONS"| ConnCheck
    ScopeCheck -->|"DEPARTMENT"| DeptCheck
    ConnCheck -->|"Yes"| Allow
    ConnCheck -->|"No"| Hide
    DeptCheck -->|"Yes"| Allow
    DeptCheck -->|"No"| Hide
```

---

## 11. Backend Development Roadmap

### Phase 1: Project Setup & Database Configuration
- Initialize Maven Spring Boot 3 project (Java 17) with Web, Data JPA, Security, Validation, PostgreSQL driver, Lombok, MapStruct, Flyway, and `springdoc-openapi`.
- Configure PostgreSQL datasource, Flyway migrations (`V1__init_schema.sql`, `V2__seed_data.sql` mirroring `mockData.js` & `communityDashboardSeed.js`), CORS, and `GlobalExceptionHandler`.
- Expose `GET /api/v1/meta/branches` with the 13 `CAMPUS_BRANCHES`.

### Phase 2: Core Entities, Repositories & File Storage
- Implement JPA entities and repositories for `User`, `StudentProfile`, `StudentCertificate`, `StudentExperience`, `AlumniProfile`, and `FileStorageService` (`POST /api/v1/files/upload`).
- **Dependency**: Required before authentication and all domain modules.

### Phase 3: Authentication & Role-Based Authorization
- Implement BCrypt password hashing, `JwtTokenProvider`, `JwtAuthenticationFilter`, `SecurityConfig`, `AuthController` (`/register`, `/login`, `/refresh`, `/logout`, `/me`).
- Enforce role guards (`STUDENT`, `ALUMNI`, `COMMUNITY`, `COORDINATOR`).
- **Dependency**: Builds on Phase 2 `User` & profile entities.

### Phase 4: Core Social, Profile & Directory Modules
- **Profiles & Links**: `PUT /users/me/profile`, `PATCH /users/me/professional-links`, `POST /students/{id}/resume`, `PATCH /students/me/teammate-status` + custom LinkedIn/GitHub/Portfolio URL validators.
- **Directories**: Paginated/filterable `GET /students` and `GET /alumni` with branch-code/name matching (`matchesBranch`).
- **Connections**: `ConnectionController` (`GET /connections`, send, accept, cancel/decline/remove).
- **Notifications Engine**: Spring event listeners + `NotificationController` with role-aware filtering.
- **Dependency**: Connections must exist before scoped `CONNECTIONS` visibility in Phase 5.

### Phase 5: Content, Collaboration & Community Modules
- **Projects**: CRUD, owner authorization, `ProjectLike`, `ProjectAlumniSupport` join/leave.
- **Alumni Posts & Campus Feed**: `AlumniPost` CRUD, likes, comments, and aggregated `GET /feed`.
- **Campus Q&A**: `Question` CRUD (blocking `ALUMNI` from asking), unique `QuestionUpvote`, `QuestionAnswer`.
- **Communities & Community Dashboard**: Public `/communities/**` + all 10 `/community-dashboard/**` endpoints with transactional `CommunityActivityLog` and `CommunityUpdate` fan-out.
- **Hackathons**: `Hackathon` read/CRUD, `HackathonApplication` submission, scoped visibility filtering, `COORDINATOR` status review.
- **Direct Messaging & Global Search**: `DirectMessage` threads & `GET /search`.

### Phase 6: Frontend API Integration
- Replace local-storage/mock mutations in `src/context/AppDataContext.jsx`, `src/hooks/useCommunityDashboard.js`, and `src/hooks/useDetailFetch.js` with `fetch` / `axios` service calls.
- Convert `FileReader.readAsDataURL` upload flows (`MyProfilePage`, `ProfessionalLinksSection`, `ProjectsPage`, `HomePage`, `EventsResourcesMeetings`) to call `POST /files/upload` and `POST /students/{id}/resume`.
- Address frontend-backend alignment gaps (see Section 12).

### Phase 7: Testing, Validation & Deployment
- Unit tests (JUnit 5 + Mockito) for visibility scoping, connection state machine, Q&A alumni restrictions, and dashboard analytics.
- Integration tests (`@SpringBootTest` + Testcontainers PostgreSQL + `MockMvc`) verifying JWT RBAC (`401`/`403`) across all role matrices.
- OpenAPI/Swagger verification, production Docker/PostgreSQL setup, and secure environment secret injection.

---

## 12. Assumptions, Frontend Gaps & Open Questions

During the frontend inspection, the following gaps and inconsistencies were identified and must be resolved before or during Phase 6 integration:

1. **Missing `coordinator` Auth UI**: `HackathonsPage.jsx`, `AppDataContext.jsx` (`canViewScopedPost`, `INITIAL_PEERS_BY_USER['coord-dr-kavita-rao']`), and `LANDING_FAQS` rely on `role === 'coordinator'`, yet `LoginPage.jsx` and `RegisterPage.jsx` only offer `student`, `alumni`, and `community`.
   - *Decision needed*: Should `coordinator` accounts be pre-seeded/admin-created only (and selectable on `LoginPage`), or also allowed in `RegisterPage`?
2. **Unreachable Guest "Add Profile" Modals**: `AlumniPage.jsx` and `StudentsPage.jsx` render `+ Add Alumni Profile` / `+ Add Student Profile` buttons only when `!currentUser`, while `App.jsx` wraps both routes in `<ProtectedRoute>`. Those modals are dead code unless public browsing or admin creation is intended.
3. **Password & USN Handling in Auth**: `RegisterPage.jsx` validates `password` and `confirmPassword` but omits them from the payload passed to `registerUser()`, and has no `usn` input field (even though `MyProfilePage.jsx` enforces `usn` for students). `LoginPage.jsx` uses `loginAsRole` which ignores passwords and loads hardcoded preset profiles.
4. **Unused Components**:
   - `src/components/HackathonTeamMatcher.jsx` implements a 5-pillar skill gap analyzer and team roster builder (with `onAddMemberToApplication` and `Send Invite`), but is not currently rendered on `HackathonsPage.jsx` or `HackathonDetailPage.jsx`. If wired in, backend should add a `hackathon_team_invites` table/endpoint.
   - `src/components/ProfileCardLinks.jsx` exists but is unused on directory cards.
5. **Community Join Semantics**: Clicking "Join Community" in `CommunitiesPage.jsx` currently grants immediate membership (`joined: true`, `membersCount + 1`) *and* creates a pending `joinRequests` item in `CommunityDashboard`. Backend must clarify whether joining requires `COMMUNITY` approval first (`PENDING_JOIN` until approved) or is instant join.
6. **Community Update Comments**: `INITIAL_COMMUNITY_UPDATES` includes `commentsCount` (3–8), but there is no comment array or commenting UI on `HomePage.jsx` or `CommunityDetailPage.jsx`. Decide whether to implement `community_update_comments` or drop `commentsCount`.
7. **Community Dashboard Events vs. Public `upcomingEvents`**: `INITIAL_COMMUNITIES` stores static `upcomingEvents`, while `CommunityDashboard` manages `events` with registrations and attendance. On the backend, unify both into `community_events` so events created in the dashboard automatically appear on `/communities/:id`.
8. **Duplicate Likes/Upvotes on `QuestionsPage` and `HomePage`**: `QuestionsPage.jsx` lets users click Upvote multiple times without tracking `upvotedBy`, and `HomePage.jsx` tracks `likedUpdates` only in component `useState`. Backend should use join tables (`question_upvotes`, `community_update_likes`) for idempotent per-user toggling.
9. **Alumni Project Publishing**: `ProjectsPage.jsx` currently allows `alumni` users to publish projects (while hiding the `Alumni Support` credit picker). Confirm whether `ALUMNI` should remain allowed to publish projects or be restricted to `STUDENT`/`COORDINATOR` creators.
10. **Open Questions for Stakeholder Alignment**:
    - Should university email domain validation (`@vistara.edu.in`) be enforced strictly during registration?
    - Should real-time WebSockets (STOMP/SockJS) be added for `/messages` and `/notifications`, or is REST polling sufficient for v1?
