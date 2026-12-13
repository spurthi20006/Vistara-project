# Vistara — Frontend Audit & Backend Handover Document

> **Purpose:** Technical handover document produced from a full source-code inspection of the existing **Vistara** React + Vite frontend (`src/`, `scripts/`, `tests/`), intended to guide backend design and implementation using **Java 17, Spring Boot 3, Maven, and PostgreSQL**.
>
> **Audit Scope & Integrity:** This document reflects **only** what actually exists in the current frontend codebase as of **2026-12-13**. No backend services, REST API calls, or database connections exist yet. UI-only placeholders, mocked authentication, ephemeral state, and `localStorage` persistence are explicitly distinguished from planned backend behaviour.

---

## 1. Frontend Architecture Overview

Vistara is a client-side **Single Page Application (SPA)** built for **Bapuji Institute of Engineering and Technology (BIET)** (`Shamanur Road, Davanagere, Karnataka 577004`).

### 1.1 Folder Structure

```text
vistara/
├── .env.example                 # Template for dev admin PBKDF2 credentials
├── .env.local                   # Local dev admin credentials (VITE_DEV_ADMIN_*)
├── index.html                   # SPA HTML entry point
├── package.json                 # Dependencies & scripts (dev, build, preview, setup:admin)
├── vite.config.js               # Vite + @vitejs/plugin-react configuration
├── scripts/
│   └── setup-admin.mjs          # Node CLI script generating PBKDF2-SHA256 admin hash into .env.local
├── public/
│   └── images/                  # Static campus, project, and avatar images (.jpg, .webp)
├── tests/                       # Node built-in test runner (*.test.mjs) verifying utils & flows
└── src/
    ├── main.jsx                 # React root mount
    ├── App.jsx                  # BrowserRouter, RouteEffects (UTM + scroll), ProtectedRoute, AdminProtectedRoute
    ├── context/
    │   ├── AppDataContext.jsx   # Monolithic global state, auth, CRUD, permissions & localStorage sync (~4,212 lines)
    │   └── ToastContext.jsx     # Toast notification queue context
    ├── data/
    │   ├── mockData.js          # Seed data & constants (CAMPUS_BRANCHES, INITIAL_*, LANDING_FAQS)
    │   └── communityDashboardSeed.js # Seed state factory for 10-section Community Dashboard
    ├── hooks/
    │   ├── useCommunityDashboard.js # Per-community dashboard state + localStorage persistence
    │   ├── useLocalStorage.js   # JSON-serialized localStorage hook with cross-tab storage listener
    │   ├── useDetailFetch.js    # Simulated async detail loading hook (280ms setTimeout)
    │   ├── useFocusTrap.js      # Modal keyboard focus trap
    │   ├── useKeyboardNav.js    # Arrow/Enter keyboard navigation (SiteSearch)
    │   ├── useScrollPosition.js # Navbar scroll shadow tracking
    │   ├── useTheme.js          # Light/dark theme persisted in localStorage
    │   └── useToast.js          # Toast hook consumer
    ├── utils/
    │   ├── adminAuth.js         # Web Crypto PBKDF2-SHA256 hashing/verification & dev admin env loader
    │   ├── alumniVerification.js# Alumni verification statuses, stats, filters
    │   ├── announcementsFeed.js # Shared feed types, audience/branch visibility, pinning/edit/delete rules, sorting
    │   ├── communityRequests.js # Community request sanitization, validation, manager permissions
    │   ├── dateFormat.js        # Date formatting & teammate deadline expiry checks
    │   ├── notifications.js     # Notification record factory & initial inbox builder
    │   ├── professionalLinks.js # URL normalizers, LinkedIn/GitHub/Portfolio/Resume validators, DataURL->Blob helper
    │   ├── studentVerification.js # Student verification statuses, stats, filters
    │   ├── userManagement.js    # Unified 4-role user normalization, stats, filters, form validation, admin safety guards
    │   └── utm.js               # sessionStorage capture/read of utm_source, utm_medium, utm_campaign
    ├── pages/                   # Route-level page components + CSS
    └── components/
        ├── CampusFeed.jsx       # Shared Home Feed & Official Announcements component
        ├── admin/               # Admin Dashboard subpanels & modals
        ├── community/           # Community Dashboard sections & CommunityRequestModal
        └── ...                  # Shared UI components (Navbar, Layout, NotificationBell, SiteSearch, etc.)
```

### 1.2 Architectural Pattern

- **State & Logic Centralization:** Almost all application state, mock authentication, business validation, permission checks, and `localStorage` mutations reside inside `src/context/AppDataContext.jsx`.
- **No Service / API Layer:** There is **no** `src/services/` or `src/api/` directory. Components invoke methods directly from `useAppData()` or `useCommunityDashboard()`.
- **Routing (`src/App.jsx`):** Uses `react-router-dom` v6 with `BrowserRouter`, custom scroll restoration (`RouteEffects`), and two route wrapper components (`ProtectedRoute` and `AdminProtectedRoute`).

### 1.3 Complete Route Inventory (`src/App.jsx`)

| Route | Component | Route Guard | Allowed / Blocked Roles (Frontend) |
|---|---|---|---|
| `/login` | `LoginPage` | Public | Open to all (`student`, `alumni`, `community` dropdown) |
| `/register` | `RegisterPage` | Public | Open to all (`student`, `alumni`, `community`; `admin` blocked in `registerUser`) |
| `/admin/login` | `AdminLoginPage` | Public | Redirects to `/admin` if `currentUser.role === 'admin'` |
| `/admin` | `AdminDashboardPage` | `AdminProtectedRoute` | `admin` only (`?section=...` selects active module) |
| `/admin/communities/*` | Redirect -> `/admin` | `AdminProtectedRoute` | Legacy redirect |
| `/admin/hackathons/*` | Redirect -> `/admin` | `AdminProtectedRoute` | Legacy redirect |
| `/` | `HomePage` | `ProtectedRoute allowCommunity` | `student`, `alumni`, `community`; `admin` redirected to `/admin` |
| `/alumni` | `AlumniPage` | `ProtectedRoute` | `student`, `alumni`; `community` -> `/profile`, `admin` -> `/admin` |
| `/alumni/:id` | `ProfileDetailPage (kind="alumni")` | `ProtectedRoute allowCommunity` | `student`, `alumni`, `community` |
| `/students` | `StudentsPage` | `ProtectedRoute` | `student`, `alumni`; `community` -> `/profile` |
| `/students/:id` | `ProfileDetailPage (kind="student")` | `ProtectedRoute allowCommunity` | `student`, `alumni`, `community` |
| `/communities` | `CommunitiesPage` | `ProtectedRoute disallowedRoles={['alumni']}` | `student` (and `coordinator` if existed); `alumni` -> `/`, `community` -> `/profile` |
| `/communities/:id` | `CommunityDetailPage` | `ProtectedRoute disallowedRoles={['alumni']}` | `student` |
| `/communities/:id/manage` | `CommunityDashboard` | `ProtectedRoute disallowedRoles={['alumni']} allowCommunity` | `community` owner OR `student` listed as community manager (verified inside `CommunityDashboard`) |
| `/projects` | `ProjectsPage` | `ProtectedRoute` | `student`, `alumni` |
| `/projects/:id` | `ProjectDetailPage` | `ProtectedRoute` | `student`, `alumni` |
| `/questions` | `QuestionsPage` | `ProtectedRoute` | `student`, `alumni` (ask form hidden for `alumni`) |
| `/hackathons` | `HackathonsPage` | `ProtectedRoute disallowedRoles={['alumni']}` | `student` (and residual `coordinator` check) |
| `/hackathons/:id` | `HackathonDetailPage` | `ProtectedRoute disallowedRoles={['alumni']}` | `student` |
| `/messages` | `MessagesPage` | `ProtectedRoute` | `student`, `alumni` |
| `/notifications` | `NotificationsPage` | `ProtectedRoute allowCommunity` | `student`, `alumni`, `community` |
| `/profile` | `MyProfilePage` | `ProtectedRoute allowCommunity` | `student`, `alumni` -> `MemberProfilePage`; `community` -> `CommunityDashboard` |
| `*` | `NotFoundPage` | Public | 404 fallback |

---

## 2. Technology Stack Currently Used

| Layer | Package / API | Version / Details |
|---|---|---|
| UI Library | `react`, `react-dom` | `^18.3.1` |
| Build Tool | `vite`, `@vitejs/plugin-react` | `^5.4.11`, `^4.3.4` |
| Routing | `react-router-dom` | `^6.28.0` |
| Document Head / SEO | `react-helmet-async` | `^2.0.5` |
| Styling | Vanilla CSS (`variables.css`, `global.css`, per-page/component CSS) | Custom CSS variables + light/dark themes |
| Browser Cryptography | Web Crypto API (`crypto.subtle` PBKDF2-SHA256) | Used for Admin & Community Request password hashing |
| Persistence | `window.localStorage` & `window.sessionStorage` | Client-side only |
| Testing | Node.js built-in test runner (`node --test tests/*.test.mjs`) | 23 passing unit/source-check tests |
| HTTP Client / State Libs | **None** | No `fetch`, `axios`, Redux, React Query, or WebSocket client |

---

## 3. Authentication and Session Management

### 3.1 How Registration Works (`RegisterPage.jsx` -> `AppDataContext.registerUser`)
1. User visits `/register` and selects `role`: `student` ("Current Student"), `alumni` ("Alumni Mentor"), or `community` ("Campus Community").
2. **Client-side validation (`RegisterPage.jsx`):**
   - `name.trim().length >= 2`
   - `email` matches `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`
   - `graduationYear` matches `/^\d{4}$/`
   - `password.length >= 8` and `confirmPassword === password`
3. **Critical Gaps in Current Registration:**
   - **Passwords are discarded:** `RegisterPage.jsx` validates `password` and `confirmPassword` in the UI, then omits them from `registrationRequestPayload`. No password hash is stored for self-registered `student`, `alumni`, or `community` accounts.
   - **No duplicate email check on `/register`:** Unlike `adminCreateUser`, `registerUser` does not check if the email already exists.
   - **No USN field for students:** `usn`, `company`, `jobRole`, `linkedinUrl`, and `verificationNote` inputs are rendered **only** when `formData.role === 'alumni'`. Student registrations initialize `usn: ''`.
   - **Community self-registration bypasses approval:** Selecting `Campus Community` on `/register` immediately creates an active community in `vistara-communities-v1` and logs in, bypassing the Student -> Admin `CommunityRequest` approval flow!
4. **Post-registration side effects:**
   - Reads UTM params from `sessionStorage` (`vistara-utm-params`).
   - Sets `verificationStatus: 'UNVERIFIED'` for `student`, `'PENDING'` for `alumni`.
   - Immediately sets `currentUser` (`localStorage: vistara-current-user`) and navigates to `/profile` (`community`) or `/`.

### 3.2 How Member Login Works (`LoginPage.jsx` -> `AppDataContext.loginAsRole`)
1. User selects `Account Role` (`student`, `alumni`, `community`), enters `email` and `password` (UI only requires `password.length >= 6`).
2. `loginAsRole(roleKey, customEmail, password)`:
   - Searches `students`, `alumni`, or `communities` by lowercase `email`.
   - **Pending/Rejected Community Request Check:** If `role === 'community'` and no active community matches the email, checks `communityRequests` (`vistara-community-requests-v1`) and throws `COMMUNITY_REQUEST_PENDING` or `COMMUNITY_REQUEST_REJECTED` with rejection reason.
   - **Fallback Bug/Mock Behaviour:** If no record matches `customEmail` in the selected pool (and it's not a pending/rejected community request), `loginAsRole` falls back to `DEFAULT_MEMBER_PROFILES[safeRole]` (`stu-kabir-sharma`, `alm-aarav-mehta`, or `com-systems-guild`) and signs the user in with that preset profile while overwriting `email` with the typed email!
   - **Account Status Check:** Rejects login if `persistedRecord.deletedAt` (`ACCOUNT_DEACTIVATED`) or `persistedRecord.accountStatus === 'SUSPENDED'` (`ACCOUNT_SUSPENDED`).
   - **Password Verification:**
     - **Students & Alumni:** Password is **completely ignored** (never checked).
     - **Seeded Communities** (without an entry in `vistara-community-credentials-v1`): Password is **ignored**.
     - **Approved Requested Communities** (with an entry in `vistara-community-credentials-v1`): Checks `matchedCred.active` and verifies `password` via `verifyAdminPassword(password, salt, hash)` (PBKDF2-SHA256).

### 3.3 How Admin Login Works (`AdminLoginPage.jsx` -> `AppDataContext.loginAdmin`)
1. Dedicated route `/admin/login` (linked subtly at the bottom of `/login`).
2. **Dev Admin Bootstrapping:** On app mount (`AppDataContext.jsx` lines 385-415), if `import.meta.env.DEV` is true and `VITE_DEV_ADMIN_EMAIL`, `VITE_DEV_ADMIN_SALT`, `VITE_DEV_ADMIN_HASH` are present (configured via `npm run setup:admin` writing `.env.local`), `adm-primary` is upserted into `vistara-admin-accounts-v1`.
3. **Role Cross-Check:** Rejects (`ACCESS_DENIED_ROLE`) if the entered email belongs to any active student, alumni, community, or `DEFAULT_MEMBER_PROFILES` entry.
4. **Credential & Status Verification:** Looks up `vistara-admin-accounts-v1` by email, verifies `account.role === 'admin'`, `!account.deletedAt`, `accountStatus !== 'SUSPENDED'`, and runs `verifyAdminPassword` (Web Crypto PBKDF2-SHA256, 100,000 iterations, constant-time hex compare).
5. Stores `sanitizeAdminSession(account)` (strips `passwordSalt` and `passwordHash`) into `vistara-current-user`.

### 3.4 Session Maintenance, Storage, Logout & Role Enforcement
- **Session Storage:** `localStorage` key `vistara-current-user` holds the full active user profile JSON object (or `null`). There is **no** token, expiry, or server validation.
- **Cross-tab Sync:** `useLocalStorage` listens for browser `storage` events.
- **Logout:** `logout()` sets `vistara-current-user` to `null`. `Navbar.jsx` and `AdminDashboardPage.jsx` redirect to `/admin/login` if the user was `admin`, else `/login`.
- **Protected Routes & Frontend-Only Enforcement:**
  - `ProtectedRoute` and `AdminProtectedRoute` in `src/App.jsx` enforce access purely in client React rendering.
  - Anyone can edit `vistara-current-user` in browser DevTools `localStorage` to set `"role": "admin"` or any `id`, instantly gaining full UI access.
- **Account Status Handling:** `accountStatus` (`ACTIVE` | `SUSPENDED`) and `deletedAt` (soft-delete timestamp) are checked at login and used to filter `activeStudents`, `activeAlumni`, `activeCommunities`, `adminUsers`, notification targets, and post permissions.

### 3.5 What Must Change for Spring Security Integration
1. **Eliminate `DEFAULT_MEMBER_PROFILES` fallback** and require real password verification for **all** accounts (`STUDENT`, `ALUMNI`, `COMMUNITY`, `ADMIN`).
2. **Remove client-side PBKDF2 hashing & `.env.local` `VITE_DEV_ADMIN_*` variables:** `VITE_*` variables are bundled into frontend JS and visible to anyone. Admin seeding must happen exclusively on the backend (Flyway/Liquibase or `CommandLineRunner`/env secrets).
3. **Issue & Validate JWTs (or OAuth2 Resource Server tokens):** Replace `vistara-current-user` trust with `Authorization: Bearer <token>` validated by Spring Security on every API call.
4. **Load Role & `accountStatus` Server-Side:** Spring Security must load the user's authoritative role, `accountStatus`, `deletedAt`, and managed communities from PostgreSQL—never trusting `role`, `id`, `authorId`, or `senderId` from client payloads.
5. **Preserve Password in `/register`:** Update `RegisterPage.jsx` to send `password` to the auth/registration API (and add student USN input if required by university policy).

---

## 4. Roles and Permissions

### 4.1 Roles Present in the Codebase
1. **`student` (`STUDENT`)**: Active, first-class role across directories, feed, projects, Q&A, hackathons, messaging, and community requests/management.
2. **`alumni` (`ALUMNI`)**: Active role for mentorship, posts, project support, Q&A answering, directories, and messaging. Intentionally restricted from `/communities` and `/hackathons`.
3. **`community` (`COMMUNITY`)**: Dedicated organizational account type restricted to `/` (Home Feed), `/profile` (renders `CommunityDashboard`), `/communities/:id/manage`, `/notifications`, `/students/:id`, and `/alumni/:id`.
4. **`admin` (`ADMIN`)**: Dedicated campus administrator role restricted to `/admin` (`AdminDashboardPage`), with moderation/pinning/announcement/verification/user-management powers.
5. *(Residual Legacy Role)* **`coordinator` (`COORDINATOR`)**: **Not** in `ACCOUNT_ROLES` (`userManagement.js`), **not** selectable in login/register/admin user creation, and blocked from Admin Dashboard tests—yet still referenced in `HackathonsPage.jsx` (`currentUser?.role === 'coordinator'`), `AppDataContext.jsx` (`canViewScopedPost`, `INITIAL_PEERS_BY_USER['coord-dr-kavita-rao']`).

### 4.2 Role-Permission Matrix

Legend: **Implemented** (works in frontend state/localStorage), **Partial** (UI/logic incomplete or inconsistent), **Planned** (placeholder/requires backend).

| Capability / Feature | `STUDENT` | `ALUMNI` | `COMMUNITY` | `ADMIN` | Status / Notes |
|---|---|---|---|---|---|
| Public Self-Registration (`/register`) | Yes | Yes | Yes *(bypasses approval)* | Blocked | **Partial** (password discarded; no student USN input; community should go through request approval) |
| Login (`/login` or `/admin/login`) | `/login` *(no password check)* | `/login` *(no password check)* | `/login` *(PBKDF2 checked for requested clubs only)* | `/admin/login` *(PBKDF2 checked)* | **Partial** (member passwords mocked) |
| View Home Feed (`/`) | All feed items + targeted Official Announcements | All except Community Updates? *(Note: `CampusFeed` actually shows Community Posts to alumni too, only hides `"Community Page ->"` link; `notifications.js` hides `/communities`)* | Home Feed + general `BOTH + ALL` Official Announcements | Embedded in `/admin?section=announcements` (excludes Projects & Q&A when `isAdminSection`) | **Implemented** (client-filtered) |
| Create/Edit/Delete/Pin **Official Announcements** | View targeted only | View targeted only | View `BOTH+ALL` only | Full CRUD + Pin + Audience/Branch targeting | **Implemented** (client-only) |
| Create/Edit/Delete/Pin **Alumni Posts** | View, Like, Comment, Delete own comment | Full CRUD + Pin **own** posts, Like, Comment, Delete any comment on own post | View, Like, Comment | **Pin/Unpin & Delete any** alumni post; Comment & Delete any comment | **Implemented** (client-only) |
| Create/Edit/Delete/Pin **Community Posts** | View, Like; **If assigned Community Manager**, can also Create/Edit/Delete/Pin under community identity | View, Like | Full CRUD + Pin **own** community posts | **Pin/Unpin & Delete any** community post | **Implemented** (client-only) |
| View Student & Alumni Directories | Full access | Full access | Route blocked (`/students`, `/alumni` -> `/profile`), can view `/students/:id` & `/alumni/:id` | Redirected to `/admin` | **Implemented** |
| Edit Own Profile & Professional Links | Full edit + Resume upload/URL + Certs + Exp + Teammate Search | Edit (`jobRole` & `company` mandatory, `mentorshipTopics`; no Resume/Certs/Exp/Teammate Search) | Edit Community Info (`name`, `category`, `location`, `meetingSchedule`, `bio`) in Dashboard | No profile edit page (edited via User Management) | **Implemented** |
| Peer Connections | Send, Accept, Decline, Cancel, Remove | Send, Accept, Decline, Cancel, Remove | Blocked from directories | Blocked | **Implemented** |
| Campus Communities Browse / Join / Leave | Browse, Join/Leave | Route blocked & hidden in Nav/Search | Route blocked on `/communities` | Redirected to `/admin` | **Partial** (`joinCommunity` both increments count immediately and creates a `joinRequests` item) |
| Request New Community | Submit proposal w/ dedicated email+password | Not shown | Not shown | Reviews & Approves/Rejects (self-approval blocked) | **Implemented** |
| Community Management Dashboard (10 sections) | Accessible at `/communities/:id/manage` **if** listed in `managerIds` / `managers` / `initialManagerId` | Blocked | Accessible at `/profile` (and `/communities/:id/manage`) | Redirected to `/admin` | **Implemented** (localStorage per community) |
| Projects Showcase | Create, View, Like, Edit/Delete **own**, credit alumni | Create, View, Like, Edit/Delete **own**, Join/Change Role/Leave others' projects (`Mentored by`, `Guided by`, `Funded by`) | Blocked | Redirected | **Implemented** |
| Campus Q&A Forum | Ask, Upvote, Answer | Upvote, Answer (**Ask form hidden & blocked**) | Blocked | Redirected | **Partial** (ephemeral `useState`; upvote deduplicated only in `CampusFeed` local state, not `QuestionsPage`) |
| Hackathons & Team Applications | Browse, Submit application (with visibility), Delete **own** | Route blocked & hidden | Blocked | Redirected | **Partial** (ephemeral `useState`; Approve/Reject buttons only visible to removed `coordinator` role) |
| Direct Messaging (`/messages`) | 1-to-1 chat with Students & Alumni | 1-to-1 chat with Students & Alumni | Blocked | Placeholder in Admin Dashboard | **Implemented** (no real-time; localStorage) |
| Notifications | Role-filtered inbox + connection bell | Filtered (excludes hackathons/communities) | Community-scoped only | Placeholder in Admin Dashboard | **Implemented** (localStorage) |
| Admin User Management | Denied | Denied | Denied | Create, View, Edit, Role Change, Suspend, Reactivate, Soft Delete | **Implemented** (localStorage) |
| Admin Student & Alumni Verification | Denied | Denied | Denied | Verify/Unverify Students (single & bulk); Approve/Reject Alumni | **Implemented** (localStorage) |
| Admin Content Reports / Analytics / Audit Logs UI | Denied | Denied | Denied | Placeholder shells only (`adminActivityLogs` populated in background, no dedicated Audit Logs table view yet) | **Planned** |

---

## 5. Module-wise Functional Audit

### A. Student Module
- **Registration & Login (`RegisterPage.jsx`, `LoginPage.jsx`):** Open registration; login does not verify passwords. Missing USN input during `/register`.
- **Profile & Editing (`MyProfilePage.jsx`, `ProfileDetailPage.jsx`, `ProfessionalLinksSection.jsx`):**
  - Core fields: `name`, `email`, `usn` (validated 5–20 alphanumeric/hyphen on edit), `department` (13 `CAMPUS_BRANCHES`), `year`/`yearOrBatch`, `avatar` (preset URLs or 5MB DataURL upload), `bio` (>= 15 chars on edit).
  - Skills & Interests: `skills` chip array, comma-separated `interests`.
  - Achievements / Credentials & Experience: `certificates` array (`title`, `issuer`, `url`, `issueDate`) and `experiences` array (`role`, `company`, `duration`, `description`). *(No separate "achievements" entity exists—certificates & experiences fulfill this role.)*
  - Professional Links & Resume: Strict validators for LinkedIn (`linkedin.com/in/` or `/pub/`), GitHub (`github.com/<user>`), Portfolio, and Resume (5MB PDF/DOC/DOCX DataURL via `FileReader` OR external `http(s)` URL).
  - Hackathon Teammate Search: `lookingForTeam`, `preferredTrack`, `teammateDeadline`, `teammateNote`, `teammateVisibility` (`public` | `connections` | `department`), `teammateDepartments`. Auto-hidden when deadline passes (`isTeammateRequestActive`).
- **Feed, Communities, Projects, Q&A, Hackathons:** Views all feed items + targeted announcements; joins/leaves communities; submits community creation requests; manages approved communities if manager; creates/edits/deletes own projects; asks/answers/upvotes Q&A; submits/deletes hackathon team applications.
- **Unreachable Code Note:** `StudentsPage.jsx` contains an `+ Add Student Profile` button/modal guarded by `{!currentUser && ...}`, which is unreachable because `/students` is wrapped in `<ProtectedRoute>`.

### B. Alumni Module
- **Existing Implemented Functionality Needing Backend Support:**
  1. **Alumni Registration & Verification Queue (`RegisterPage.jsx`, `AlumniVerificationPanel.jsx`, `AlumniVerificationBadge.jsx`):** Collects `company`, `jobRole`, `usn` (optional), `linkedinUrl` (optional), `verificationNote` (optional), `graduationYear`, `department`. Initializes `verificationStatus: 'PENDING'`. Admin can `APPROVE` or `REJECT` with optional/required reason. Only `APPROVED` displays the public `Verified` badge on `/alumni` and `/alumni/:id`. Note: `PENDING`/`REJECTED` alumni can still log in and use the portal; `MyProfilePage.jsx` displays a status banner.
  2. **Alumni Profile & Edit (`MyProfilePage.jsx`, `ProfileDetailPage.jsx`):** `jobRole` and `company` are mandatory on edit; `location`, `graduationYear`, `skills`, `mentorshipTopics`, `bio`, `avatar`, and `ProfessionalLinksSection` (`showResume={false}`).
  3. **Alumni Broadcast Posts (`CampusFeed.jsx`, `MyProfilePage.jsx`, `ProfileDetailPage.jsx`, `AlumniPostInteractions.jsx`):** Create, edit, delete, pin/unpin own posts with `title`, `content`, `category`, `tags` (`ALUMNI_POST_TAGS`), `schedule`, `linkUrl`, `photoUrl`, `videoUrl`, `fileAttachment`, likes (`likedBy`, `likesCount`), and comments (`comments`, `commentsCount`).
  4. **Project Publishing & Alumni Support (`ProjectsPage.jsx`, `ProjectDetailPage.jsx`, `ProjectAlumniSupport.jsx`):** Alumni can publish/edit/delete their own projects and can join/change-role/leave other members' projects as `Mentored by`, `Guided by`, or `Funded by`.
  5. **Q&A Participation (`QuestionsPage.jsx`):** Alumni can upvote and submit answers, while the "Ask the Community" form is hidden and blocked for `alumni`.
  6. **Networking & Messaging:** Student/Alumni directories, peer connections (`peersByUser`), 1-to-1 messaging (`MessagesPage.jsx`), and filtered notifications.
  7. *(Unreachable code note: `AlumniPage.jsx` also has an unreachable `{!currentUser && ...}` "+ Add Alumni Profile" modal.)*
- **Postponed / Intentionally Excluded Alumni Features (DO NOT implement as immediate requirements):**
  - Access to `/communities` and `/hackathons` is intentionally blocked and hidden in `Navbar.jsx`, `SiteSearch.jsx`, and `App.jsx`.
  - Remaining alumni-specific frontend features (e.g., dedicated alumni mentorship booking/scheduling flows, referral application tracking, alumni events/chapter tools) have been intentionally postponed.

### C. Community Module
- **Dual Creation Paths (Inconsistency):**
  1. **Intended Student Request Flow (`CommunitiesPage.jsx` -> `CommunityRequestModal.jsx` -> `submitCommunityRequest`):**
     - Available to signed-in `student` accounts (`+ Request New Community`).
     - Auto-attaches requester profile (`requesterUserId`, `requesterName`, `requesterEmail`, `requesterUsn`, `requesterDepartment`, `requesterYear`).
     - Collects `communityName`, `category` (`COMMUNITY_CATEGORIES`), `description`, `purpose`, `proposedActivities`, `location`, `logo`, and **dedicated community credentials** (`communityEmail`, `password`, `confirmPassword`).
     - Validation (`validateCommunityRequestForm`): enforces `communityEmail !== requesterEmail`, no duplicate email in `adminUsers` or non-rejected `communityRequests`, password >= 8 chars.
     - Hashes password immediately via Web Crypto PBKDF2-SHA256 (`100,000` iterations + 16-byte salt) and stores it in `vistara-community-credentials-v1` with `active: false`. Strips password fields via `sanitizeCommunityRequest` before storing request in `vistara-community-requests-v1`.
  2. **Legacy `/register` Community Option:** `RegisterPage.jsx` still offers `community` in the dropdown, bypassing approval and creating an active community without credentials.
- **Admin Approval / Rejection Flow (`CommunityRequestsPanel.jsx`, `AppDataContext.jsx`):**
  - Self-approval/self-rejection prevented (`requesterUserId === actor.id` or matching email).
  - **On Approve (`adminApproveCommunityRequest`):** Creates new `Community` in `vistara-communities-v1`, assigns requester as `initialManagerId` and adds them to `managerIds` / `managers` / `organizers`, sets `vistara-community-credentials-v1[requestId].active = true` and links `communityId`, updates request to `APPROVED`, notifies requester, and logs `COMMUNITY_REQUEST_APPROVED`.
  - **On Reject (`adminRejectCommunityRequest`):** Requires reason >= 5 chars, sets `REJECTED`, notifies requester, logs `COMMUNITY_REQUEST_REJECTED`. Credentials remain `active: false`.
- **Community Identity, Authentication & Manager Permissions (`canManageCommunity`):**
  - **Login as Community Account:** Dedicated email + password verified against `vistara-community-credentials-v1` (if present). Opens `/profile` (`CommunityDashboard`) and `/` (Home Feed).
  - **Student Manager Access:** A `student` listed in `initialManagerId`, `managerIds`, or `managers` sees `Manage` on `/communities`, `Manage Community` on `/communities/:id`, accesses `/communities/:id/manage`, and sees `+ Post as Community` on `CampusFeed`.
  - **Community Posts:** Published to `vistara-community-updates-v1` under `communityName` and `communityLogo`, never exposing the personal student manager's name as primary author.
- **Community Dashboard (`CommunityDashboard.jsx`, `useCommunityDashboard.js`):**
  - 10 sections stored per-community in `vistara-community-dashboard-v1`: `overview`, `members` (roster + `joinRequests` approve/decline), `announcements` (internal notices + synced Home Feed posts), `events` (CRUD + registrations + attendance `Registered`/`Checked In`/`Absent`), `tasks`, `discussions`, `resources` (2MB DataURL or URL), `meetings` (agenda, minutes, decisions), `analytics` (computed), and `activity` (auto-logged).
- **UI/Persistence Split Bug:** Clicking `Join Community` on `CommunitiesPage`/`CommunityDetailPage` immediately sets `joined: true` & increments `membersCount` in `vistara-communities-v1` **AND** writes a `joinRequests` entry to `vistara-community-dashboard-v1` (without updating `communities.membersCount` when approved/declined later). Also, `joined` is a boolean on the shared community object rather than per-user membership!

### D. Admin Module
- **Admin Login (`/admin/login`):** Functional client-side PBKDF2-SHA256 verification against `vistara-admin-accounts-v1` (seeded from `.env.local` in dev).
- **Admin Dashboard (`/admin`, `AdminDashboardPage.jsx`):**
  - **Implemented (Client-Side `localStorage`):**
    1. `user-management` (`UserManagementPanel.jsx`): KPI stats (total, students, alumni, communities, admins, suspended); search by name/email; filter by role, 13 branches, status; sort; paginate; Add/Edit user (including explicit role migration across collections); Suspend/Reactivate (with reason); Soft Delete (`deletedAt`); last-admin & self-protection guards (`checkAdminAccountGuard`); provisional activity log toggle.
    2. `student-verification` (`StudentVerificationPanel.jsx`): KPI stats (total, verified, unverified, recently registered <= 30d, suspended); search name/email/USN; filter verification/branch/year/status; single & bulk Verify / Mark Unverified with optional note; detail modal; provisional activity log. Marking `VERIFIED`/`UNVERIFIED` is purely informational and does not restrict login.
    3. `alumni-verification` (`AlumniVerificationPanel.jsx`): KPI stats (total, pending, approved, rejected); quick status tabs + search + branch/year filters; Approve / Reject with modal confirmation & reason; updates alumni badge across app; provisional activity log.
    4. `community-requests` (`CommunityRequestsPanel.jsx`): KPI stats (total, pending, approved, rejected); search + status filter; detail modal showing proposal + requester USN/branch/email (never password); Approve / Reject with self-review block.
    5. `announcements` (`AnnouncementsFeedPanel.jsx`): Renders `<CampusFeed isAdminSection />` for creating/editing/deleting/pinning Official Announcements (with audience & branch targeting) and pinning/deleting/comment-moderating Alumni & Community posts.
  - **Placeholders / Not Implemented Yet (Render "Module Placeholder" UI):**
    - `dashboard`: Overview shell showing current admin session metadata and clickable module status tiles (no live platform metrics).
    - `direct-messages`: Placeholder.
    - `notifications`: Placeholder.
    - `content-reports`: Placeholder.
    - `analytics`: Placeholder.
    - `audit-logs`: Placeholder (even though `adminActivityLogs` is already populated into `vistara-admin-activity-v1` by the 5 implemented modules and shown inside sub-panel toggles).

### E. Home Feed and Announcements (`CampusFeed.jsx`, `announcementsFeed.js`)
*(Detailed breakdown in Section 9 below.)*

### F. Notifications and Messaging (`NotificationBell.jsx`, `NotificationsPage.jsx`, `MessagesPage.jsx`)
*(Detailed breakdown in Section 11 below.)*

---

## 6. Existing Data Models and Relationships

> **Strict Accuracy Note:** The schemas below reflect **exact fields currently present** in frontend source files (`mockData.js`, `AppDataContext.jsx`, `communityDashboardSeed.js`, `adminAuth.js`, `userManagement.js`, `communityRequests.js`, `announcementsFeed.js`, `notifications.js`). Recommended backend additions are separated at the end of this section.

### 6.1 Core Identity & Account Models

#### 1. `AdminAccount` (`localStorage: vistara-admin-accounts-v1`)
| Field | Type | Req/Opt | Notes |
|---|---|---|---|
| `id` | `string` (`adm-primary` / `adm-${ts}`) | Required | Primary identifier |
| `name` | `string` | Required | Display name |
| `email` | `string` | Required | Normalized lowercase |
| `role` | `string` (`'admin'`) | Required | Fixed role |
| `roleLabel` | `string` (`'Administrator'`) | Required | UI label |
| `department` | `string` | Optional | Default `'Campus Administration'` |
| `passwordSalt` | `string` (hex) | Required | 16-byte random salt |
| `passwordHash` | `string` (hex) | Required | PBKDF2-SHA256 256-bit hash |
| `accountStatus` | `string` (`'ACTIVE' \| 'SUSPENDED'`) | Required | Default `'ACTIVE'` |
| `suspendedReason` | `string` | Optional | Set on suspend |
| `suspendedAt` | `string` (ISO) | Optional | Set on suspend |
| `suspendedBy` | `object \| null` (`{id, name, email}`) | Optional | Acting admin |
| `deletedAt` | `string` (ISO) | Optional | Soft-delete marker |
| `deletedBy` | `object \| null` (`{id, name, email}`) | Optional | Acting admin |
| `deletionReason` | `string` | Optional | Soft-delete reason |
| `createdAt` | `string` (`YYYY-MM-DD`) | Required | Date created |
| `updatedAt` | `string` (`YYYY-MM-DD`) | Required | Date updated |

#### 2. `StudentProfile` (`localStorage: vistara-students-v1`)
| Field | Type | Req/Opt | Notes |
|---|---|---|---|
| `id` | `string` (`stu-*` / `usr-*`) | Required | Identifier |
| `name` | `string` | Required | Full name |
| `email` | `string` | Required | Email address |
| `role` | `string` (`'student'`) | Optional in seed | Present on registered/created users |
| `roleLabel` | `string` (`'Student'`) | Optional | UI label |
| `usn` | `string` | Optional | Uppercase USN (missing in `/register`, required on `/profile` edit) |
| `department` | `string` | Required | Branch full name (`CAMPUS_BRANCHES[].name`) |
| `year` | `string` | Required | e.g., `'4th Year B.E'` |
| `yearOrBatch` | `string` | Optional | Used in `currentUser` / `MyProfilePage` |
| `graduationYear` | `string` | Optional | 4-digit year string on `/register` & Admin create |
| `avatar` | `string` | Optional | Image path, URL, or `data:image/*` Base64 |
| `bio` | `string` | Optional | >= 15 chars on `/profile` edit |
| `skills` | `string[]` | Optional | Default `[]` |
| `interests` | `string[]` | Optional | Default `[]` |
| `linkedinUrl` | `string` | Optional | Validated `linkedin.com/in/` or `/pub/` |
| `githubUrl` | `string` | Optional | Validated `github.com/` |
| `portfolioUrl` | `string` | Optional | Validated `http(s)` URL |
| `resumeUrl` | `string` | Optional | External URL or `data:application/*` Base64 |
| `resumeName` | `string` | Optional | Uploaded filename |
| `resumeSize` | `number` | Optional | Bytes (<= 5MB) |
| `lookingForTeam` | `boolean` | Optional | Hackathon teammate flag |
| `preferredTrack` | `string` | Optional | e.g. `'Campus Sustainability'` |
| `teammateDeadline` | `string` (`YYYY-MM-DD`) | Optional | Required if `lookingForTeam` |
| `teammateNote` | `string` | Optional | Teammate search note |
| `teammateVisibility` | `string` | Optional | `'public' \| 'connections' \| 'department'` |
| `teammateDepartments` | `string[]` | Optional | Required if visibility is `'department'` |
| `certificates` | `Certificate[]` | Optional | Embedded `{ id, title, issuer, url, issueDate }` |
| `experiences` | `Experience[]` | Optional | Embedded `{ id, role, company, duration, description }` |
| `utm` | `object` | Optional | `{ utm_source, utm_medium, utm_campaign }` |
| `accountStatus` | `string` | Optional | `'ACTIVE' \| 'SUSPENDED'` |
| `verificationStatus` | `string` | Optional | `'VERIFIED' \| 'UNVERIFIED'` |
| `verifiedAt` | `string` | Optional | ISO timestamp |
| `verifiedBy` | `object \| null` | Optional | `{ id, name, email }` |
| `verificationReason` | `string` | Optional | Admin note |
| `suspendedReason`, `suspendedAt`, `suspendedBy` | `string / object` | Optional | Suspension audit |
| `deletedAt`, `deletedBy`, `deletionReason` | `string / object` | Optional | Soft-delete audit |
| `createdAt`, `updatedAt` | `string` | Optional | `YYYY-MM-DD` |

#### 3. `AlumniProfile` (`localStorage: vistara-alumni-v1`)
| Field | Type | Req/Opt | Notes |
|---|---|---|---|
| `id` | `string` (`alm-*` / `usr-*`) | Required | Identifier |
| `name` | `string` | Required | Full name |
| `email` | `string` | Required | Email address |
| `role` | `string` | Required in seed | **Naming collision:** stores job title (e.g. `'Senior Backend Engineer'`) in `vistara-alumni-v1`, whereas in `currentUser` `role` is `'alumni'` and `jobRole` holds the job title! |
| `jobRole` | `string` | Optional/Req | Job designation (mandatory on `/profile` edit & Admin create) |
| `company` | `string` | Required | Current company |
| `location` | `string` | Optional | City/state |
| `department` | `string` | Required | Academic branch name |
| `graduationYear` | `number \| string` | Required | 4-digit year |
| `usn` | `string` | Optional | Uppercase USN |
| `avatar` | `string` | Optional | Path/URL/DataURL |
| `bio` | `string` | Optional | Profile bio |
| `skills` | `string[]` | Optional | Technical skills |
| `mentorshipTopics` | `string[]` | Optional | Topics mentored |
| `linkedinUrl`, `githubUrl`, `portfolioUrl` | `string` | Optional | Validated URLs |
| `verificationStatus` | `string` | Optional | `'PENDING' \| 'APPROVED' \| 'REJECTED'` (missing in seed -> normalized to `PENDING`!) |
| `verificationNote` | `string` | Optional | Applicant-submitted verification reference |
| `submittedAt` | `string` | Optional | Application submission date |
| `verifiedAt`, `verifiedBy`, `verificationReason` | `string / object` | Optional | Admin decision metadata |
| `accountStatus`, `suspended*`, `deleted*`, `utm` | `string / object` | Optional | Same lifecycle fields as Student |
| `createdAt`, `updatedAt` | `string` | Optional | `YYYY-MM-DD` |

#### 4. `Branch` (Hardcoded `CAMPUS_BRANCHES` in `src/data/mockData.js`)
13 fixed branches: `{ code: string, name: string, label: string }`.
Codes: `CS&E`, `IS&E`, `CS&DS`, `AIML`, `CS&BS`, `CS&D`, `EC&E`, `EEE`, `BT`, `Chemical`, `Civil`, `Mechanical`, `Textile`.

---

### 6.2 Community & Community Dashboard Models

#### 5. `Community` (`localStorage: vistara-communities-v1`)
| Field | Type | Req/Opt | Notes |
|---|---|---|---|
| `id` | `string` (`com-*`) | Required | Identifier (also acts as user ID when logged in as community) |
| `requestId` | `string` | Optional | Originating `CommunityRequest.id` |
| `name` | `string` | Required | Community display name |
| `email` | `string` | Optional in seed | Dedicated community email (missing on 4 of 5 seeded communities; `com-systems-guild` has fallback) |
| `category` | `string` | Required | e.g., `'Engineering'`, `'Technical'` |
| `department` | `string` | Optional | Associated branch |
| `logo` | `string` | Optional | 2-char monogram or image URL |
| `banner` | `string \| null` | Optional | Banner image path |
| `description` | `string` | Required | About text |
| `purpose` | `string` | Optional | From approved request |
| `proposedActivities` | `string` | Optional | From approved request |
| `lead` | `string` | Required | Lead / initial requester name |
| `location` | `string` | Optional | Campus venue |
| `meetingSchedule` | `string` | Optional | Weekly schedule string |
| `tags` | `string[]` | Optional | Focus tags |
| `membersCount` | `number` | Required | Aggregate count |
| `joined` | `boolean` | Required in seed | Global boolean flag (not per-user!) |
| `initialManagerId` | `string` | Optional | Student user ID of requester |
| `managerIds` | `string[]` | Optional | Student user IDs allowed to manage |
| `managers` | `CommunityManager[]` | Optional | Embedded `[{ userId, name, email, usn, roleLabel, assignedAt }]` |
| `organizers` | `object[]` | Optional | Embedded `[{ id, name, role, kind }]` |
| `upcomingEvents` | `object[]` | Optional | Embedded `[{ id, title, date, location, description }]` |
| `accountStatus`, `suspended*`, `deleted*`, `createdAt`, `updatedAt` | `string / object` | Optional | Account lifecycle |

#### 6. `CommunityRequest` (`localStorage: vistara-community-requests-v1`)
| Field | Type | Req/Opt | Notes |
|---|---|---|---|
| `id` | `string` (`creq-*`) | Required | Request ID |
| `communityName` | `string` | Required | Min 3 chars |
| `category` | `string` | Required | From `COMMUNITY_CATEGORIES` |
| `description` | `string` | Required | Min 15 chars |
| `purpose` | `string` | Required | Min 10 chars |
| `proposedActivities` | `string` | Required | Min 10 chars |
| `logo` | `string` | Optional | URL/image path or blank |
| `location` | `string` | Optional | Default `'Main Campus'` |
| `meetingSchedule` | `string` | Optional | Default `'Weekly Campus Session'` |
| `communityEmail` | `string` | Required | Distinct from `requesterEmail` & existing accounts |
| `requesterUserId` | `string` | Required | Auto-populated from `currentUser.id` |
| `requesterName` | `string` | Required | Auto-populated from `currentUser.name` |
| `requesterEmail` | `string` | Required | Auto-populated from `currentUser.email` |
| `requesterUsn` | `string` | Optional | Auto-populated from `currentUser.usn` |
| `requesterDepartment` | `string` | Optional | Auto-populated from `currentUser.department` |
| `requesterYear` | `string` | Optional | Auto-populated from `currentUser.year` |
| `status` | `string` | Required | `'PENDING' \| 'APPROVED' \| 'REJECTED'` |
| `submittedAt` | `string` | Required | ISO timestamp |
| `reviewedAt` | `string` | Optional | ISO timestamp |
| `reviewedBy` | `object \| null` | Optional | `{ id, name, email }` |
| `rejectionReason` | `string` | Optional | Required >= 5 chars on reject |
| `approvedCommunityId` | `string` | Optional | Linked `Community.id` |

#### 7. `CommunityCredential` (`localStorage: vistara-community-credentials-v1`)
Map keyed by `requestId`: `{ requestId, communityId, email, passwordSalt, passwordHash, active: boolean, createdAt, activatedAt? }`.

#### 8. `CommunityDashboardState` (`localStorage: vistara-community-dashboard-v1`, keyed by `communityId`)
Contains per-community operational collections:
- `members[]`: `{ id, studentId?, name, email, department, year, role, responsibility, status ('Active'|'Inactive'), joinedAt, engagementScore }`
- `joinRequests[]`: `{ id, studentId, name, email, department, year, message, requestedAt }`
- `announcements[]`: `{ id, feedPostId?, title, content, audience, status ('Published'|'Scheduled'|'Draft'), scheduledFor, linkUrl?, photoUrl?, fileAttachment?, pinned, createdAt, views }`
- `events[]`: `{ id, title, date, time, venue, capacity, description, status ('Upcoming'|'Completed'|'Draft'), registrations: [{ id, memberName, email, status ('Registered'|'Checked In'|'Absent') }] }`
- `tasks[]`: `{ id, title, assignee, priority ('High'|'Medium'|'Low'), deadline, status ('Pending'|'In Progress'|'Completed'), notes }`
- `discussions[]`: `{ id, author, authorRole, type ('Query'|'Suggestion'|'Feedback'), subject, message, status ('Open'|'In Review'|'Resolved'), createdAt, reply }`
- `resources[]`: `{ id, title, category, fileName, fileSize, url, uploadedBy, uploadedAt, description }`
- `meetings[]`: `{ id, title, date, time, location, status ('Scheduled'|'Completed'), attendeesCount, agenda: string[], minutes, decisions: string[] }`
- `activityLog[]`: `{ id, timestamp, category, action, detail, actor, actorId?, actorRole? }`

---

### 6.3 Feed, Posts & Audience Models

#### 9. `OfficialAnnouncement` (`localStorage: vistara-official-announcements-v1`)
| Field | Type | Req/Opt | Notes |
|---|---|---|---|
| `id` | `string` (`oann-*`) | Required | Primary ID |
| `postType` | `string` (`'ADMIN_ANNOUNCEMENT'`) | Required | Fixed type |
| `authorId`, `authorName`, `authorRole` | `string` | Required | Admin author metadata |
| `title`, `content` | `string` | Required | Title >= 3 chars, content >= 10 chars |
| `schedule`, `linkUrl`, `photoUrl`, `videoUrl` | `string` | Optional | Media/URLs/timing |
| `fileAttachment` | `object \| null` | Optional | `{ name, size, url }` |
| `targetAudience` | `string` | Required | `'STUDENTS' \| 'ALUMNI' \| 'BOTH'` |
| `targetBranches` | `string[]` | Required | `['ALL']` or array of branch codes (e.g. `['CS&E', 'AIML']`) |
| `isPinned` | `boolean` | Required | Pin flag |
| `pinnedBy`, `pinnedAt` | `string` | Optional | Pin audit |
| `status` | `string` | Required | `'PUBLISHED'` |
| `createdAt`, `createdTimestamp`, `updatedAt` | `string` | Required | Date + ISO timestamp |

#### 10. `AlumniPost` (`localStorage: vistara-alumni-posts`)
- Fields: `id`, `postType` (`'ALUMNI_POST'`), `authorId`, `author`, `authorRole`, `authorAvatar`, `title`, `content`, `category`, `tags: string[]`, `linkUrl`, `schedule`, `photoUrl`, `videoUrl`, `fileAttachment` (`{ name, size, url } | null`), `mediaAttachments`, `isPinned`, `pinnedBy`, `pinnedAt`, `createdAt`, `createdTimestamp`, `updatedAt`, `likesCount`, `likedBy: string[]`, `commentsCount`, `comments: AlumniPostComment[]`.
- Embedded `AlumniPostComment`: `{ id, authorId, author, authorRole, authorAvatar, text, createdAt }`.

#### 11. `CommunityUpdate` (`localStorage: vistara-community-updates-v1`)
- Fields: `id`, `postType` (`'COMMUNITY_POST'`), `communityId`, `communityName`, `communityLogo`, `category`, `author`, `authorRole`, `createdByUserId`, `title`, `content`, `schedule`, `linkUrl`, `photoUrl`, `videoUrl`, `fileAttachment`, `isPinned`, `pinnedBy`, `pinnedAt`, `createdAt`, `createdTimestamp`, `updatedAt`, `likesCount`, `likedBy: string[]`, `commentsCount`, `comments: []`.

#### 12. `PostAudience` / Scoped Visibility
Two separate targeting models exist in the frontend:
1. **Official Announcements Targeting (`announcementsFeed.js`):** `{ targetAudience: 'STUDENTS' | 'ALUMNI' | 'BOTH', targetBranches: ['ALL'] | BranchCode[] }`.
2. **Student Teammate & Hackathon Application Visibility (`VisibilitySelector.jsx`):** `{ visibility: 'public' | 'connections' | 'department', targetDepartments: BranchName[] }`.

---

### 6.4 Collaboration, Messaging, Notification & Audit Models

- **Project (`vistara-projects-v1`):** `{ id, title, domain, thumbnail, videoUrl, summary, description, techStack: string[], team: string[], githubUrl, deploymentUrl, ownerId, likesCount, likedBy: string[], alumniSupport: [{ id, name, roleType ('Mentored by'|'Guided by'|'Funded by'), company, jobRole, joinedAt }], updatedAt }`.
- **Question & Answer (`useState` from `INITIAL_QUESTIONS`):** `{ id, title, body, tag, author, authorRole, createdAt, upvotes, answers: [{ id, author, authorRole, body, createdAt }] }`.
- **Hackathon (`useState` from `INITIAL_HACKATHONS`):** `{ id, title, banner, date, mode, location, prizePool, tracks: string[], eligibility, registrationDeadline, schedule: [{ time, title, detail }], sponsors: [{ name, tier }], description }`.
- **HackathonApplication (`useState` from `INITIAL_HACKATHON_APPLICATIONS`):** `{ id, hackathonId, hackathonTitle, hackathonUrl, teamFinderDeadline, otherInfo, teamName, leadName, leadEmail, track, domain, projectType, memberCount, pitch, status ('Pending'|'Accepted'|'Rejected'), visibility, targetDepartments: string[], submittedById, submittedAt }`.
- **PeerConnection (`vistara-peers-by-user`):** Map `{ [userId]: { [peerId]: 'connected' | 'pending' | 'incoming' } }`.
- **Message (`vistara-messages-by-thread`):** Map keyed by sorted `[id1, id2].sort().join('__')` -> Array of `{ id, senderId, senderName, senderRole, text, createdAt }`.
- **Notification (`vistara-notifications-by-user-v1`):** Map `{ [userId]: Notification[] }`, where `Notification` is `{ id, type, title, description, timestamp, actorId, actorName, actorRole, actorAvatar, communityId, targetUrl, read: boolean }`.
  - Valid `type` values (`NOTIFICATION_TYPE_META`): `connection_request`, `connection_accepted`, `message`, `engagement`, `project_interaction`, `hackathon_event`, `announcement`, `opportunity`, `community_join_request`, `community_event`, `community_feedback`, `community_task`, `community_update`.
- **AdminActivityLog (`vistara-admin-activity-v1`):** `{ id, actionType, timestamp, adminId, adminName, adminEmail, targetId, targetName, targetEmail, targetRole, reason, details, provisional: true }`.

### 6.5 Entity Relationships (Current Frontend Logical Model)

```mermaid
erDiagram
    ADMIN_ACCOUNT ||--o{ ADMIN_ACTIVITY_LOG : "records"
    STUDENT_PROFILE ||--o{ CERTIFICATE : "embeds"
    STUDENT_PROFILE ||--o{ EXPERIENCE : "embeds"
    STUDENT_PROFILE ||--o{ COMMUNITY_REQUEST : "submits"
    COMMUNITY_REQUEST ||--o| COMMUNITY_CREDENTIAL : "generates"
    COMMUNITY_REQUEST ||--o| COMMUNITY : "approved into"
    COMMUNITY ||--o{ COMMUNITY_MANAGER : "managed by students"
    COMMUNITY ||--o| COMMUNITY_DASHBOARD_STATE : "operates"
    COMMUNITY ||--o{ COMMUNITY_UPDATE : "publishes"
    ALUMNI_PROFILE ||--o{ ALUMNI_POST : "publishes"
    ALUMNI_POST ||--o{ ALUMNI_POST_COMMENT : "has"
    ADMIN_ACCOUNT ||--o{ OFFICIAL_ANNOUNCEMENT : "publishes"
    STUDENT_PROFILE ||--o{ PROJECT : "owns"
    PROJECT ||--o{ PROJECT_ALUMNI_SUPPORT : "supported by"
```

### 6.6 Recommended Additional Fields for Backend Implementation
*(Not currently in frontend; recommended for PostgreSQL/Spring Boot)*:
- **Unified `users` table:** `id (UUID)`, `email (unique)`, `password_hash` (or external `auth_user_id`), `role`, `account_status`, `is_verified`, `deleted_at`, `created_at`, `updated_at`, `version` (optimistic locking).
- **Per-user Join Tables** instead of arrays/booleans: `community_memberships(community_id, user_id, status, role)` (replaces global `community.joined`), `post_likes(post_id, user_id)`, `question_upvotes(question_id, user_id)`.
- **File Metadata / Storage Keys:** Replace inline Base64 DataURLs (`avatar`, `resumeUrl`, `photoUrl`, `videoUrl`, `fileAttachment.url`, `thumbnail`) with `storage_key`, `mime_type`, `byte_size`, and served URLs.
- **Per-Participant Message Visibility:** `hidden_for_sender`, `hidden_for_recipient` on `direct_messages` so clearing chat history does not delete the other party's history.
- **Refresh Tokens / Token Revocation:** `token_version` or refresh token table if issuing Spring Boot JWTs.

---

## 7. Existing API Endpoints

**None.**
- Existing HTTP endpoints: **0**
- Existing HTTP methods / DTOs: **0**
- Existing API service files: **0**
- Existing database / Supabase / WebSocket client connections: **0**

*(Note: `backend requirements.md` and `plan.md` in the repository root contain proposed future API specs written prior to the Admin Dashboard, Student/Alumni Verification, Community Request, and Shared Feed refactors; they are out of date relative to the current frontend code and have zero implementation in `src/`.)*

---

## 8. Data Persistence and Storage

### 8.1 Browser Storage & State Inventory

| Feature / Domain | Persistence Classification | Storage Mechanism / Key |
|---|---|---|
| Active user session | Browser storage (`localStorage`) | `vistara-current-user` |
| Admin accounts (hashed) | Browser storage (`localStorage`) + `.env.local` (dev seed) | `vistara-admin-accounts-v1` |
| Admin activity logs | Browser storage (`localStorage`) | `vistara-admin-activity-v1` |
| Students & Student Verification | Browser storage (`localStorage`) + seed `INITIAL_STUDENTS` | `vistara-students-v1` |
| Alumni & Alumni Verification | Browser storage (`localStorage`) + seed `INITIAL_ALUMNI` | `vistara-alumni-v1` |
| Communities | Browser storage (`localStorage`) + seed `INITIAL_COMMUNITIES` | `vistara-communities-v1` |
| Community creation requests | Browser storage (`localStorage`) | `vistara-community-requests-v1` |
| Community credentials (PBKDF2) | Browser storage (`localStorage`) | `vistara-community-credentials-v1` |
| Community 10-section Dashboard | Browser storage (`localStorage`) + seed factory | `vistara-community-dashboard-v1` |
| Official Announcements | Browser storage (`localStorage`) + seed | `vistara-official-announcements-v1` |
| Community Updates (Feed Posts) | Browser storage (`localStorage`) + seed `INITIAL_COMMUNITY_UPDATES` | `vistara-community-updates-v1` |
| Alumni Posts & Comments | Browser storage (`localStorage`) + seed `INITIAL_ALUMNI_POSTS` | `vistara-alumni-posts` |
| Projects & Alumni Support | Browser storage (`localStorage`) + seed `INITIAL_PROJECTS` | `vistara-projects-v1` |
| Peer Connections | Browser storage (`localStorage`) + `INITIAL_PEERS_BY_USER` | `vistara-peers-by-user` |
| Direct Messages | Browser storage (`localStorage`) + `INITIAL_MESSAGES_BY_THREAD` | `vistara-messages-by-thread` |
| Notifications | Browser storage (`localStorage`) + dynamic builder | `vistara-notifications-by-user-v1`, `vistara-com-notifs-<id>`, `vistara-incoming-requests-v1`, `vistara-project-notifs-v1` |
| Theme & Cookie Consent | Browser storage (`localStorage`) | `vistara-theme`, `vistara-cookie-consent` |
| UTM Referral Params | Browser storage (`sessionStorage`) | `vistara-utm-params` |
| Campus Q&A (`questions`) | **In-memory React `useState` (ephemeral)** | Resets on reload (`INITIAL_QUESTIONS`) |
| Hackathons & Applications | **In-memory React `useState` (ephemeral)** | Resets on reload (`INITIAL_HACKATHONS`, `INITIAL_HACKATHON_APPLICATIONS`) |
| Branches, Post Tags, FAQs, Contact | **Hardcoded** | `src/data/mockData.js` |
| Admin Reports / Analytics / Audit UI | **Not implemented yet** | Placeholder panels in `AdminDashboardPage.jsx` |

---

## 9. Home Feed and Announcement Behaviour

The Home Feed (`HomePage.jsx`) and Admin Announcements (`AnnouncementsFeedPanel.jsx`) share a single component: `src/components/CampusFeed.jsx`.

1. **Feed Composition:**
   - **HomePage (`isAdminSection = false`):** Aggregates `officialAnnouncements` (`ADMIN_ANNOUNCEMENT`), `alumniPosts` (`ALUMNI_POST`), `communityUpdates` (`COMMUNITY_POST`), `projects` (`project`), and `questions` (`post`).
   - **Admin Dashboard (`isAdminSection = true`):** Aggregates only `officialAnnouncements`, `alumniPosts`, and `communityUpdates` (projects and Q&A are omitted).
2. **Post Creation & Editing:**
   - **Admin Announcements:** `+ New Announcement` opens the unified composer modal in `'admin'` mode (`title`, `schedule`, `targetAudience`, `targetBranches`, `linkUrl`, `content`, `photoUrl` DataURL, `videoUrl` DataURL, `fileAttachment` `{name, size, url}` DataURL, `isPinned`).
   - **Alumni Posts:** `+ New Alumni Post` (or `/?compose=1` from Navbar `+ Post`, or MyProfilePage) opens the unified modal in `'alumni'` mode (includes `AlumniPostTagPicker` from `ALUMNI_POST_TAGS`, no audience/branch targeting).
   - **Community Posts:** `+ Post as Community` opens the Community Post modal for users passing `canUserPublishCommunityPost(c, currentUser)` (active/approved community account OR assigned student manager). Also editable from `CommunityDashboard` -> `AnnouncementsSection`.
3. **Permissions (`src/utils/announcementsFeed.js`):**
   - **Edit (`canUserEditPost`):** Admin edits `ADMIN_ANNOUNCEMENT` only; Alumni edits own `ALUMNI_POST` (`authorId === user.id`); Community account / student manager edits own `COMMUNITY_POST`. Admins **cannot** edit Alumni or Community posts.
   - **Delete (`canUserDeletePost`):** Admin can delete **any** `ADMIN_ANNOUNCEMENT`, `ALUMNI_POST`, or `COMMUNITY_POST` (logged to `adminActivityLogs` as `MODERATION_POST_DELETED`); otherwise same as edit owner.
   - **Pin/Unpin (`canUserPinPost`):** Admin can pin/unpin **all three post types** (`ADMIN_ANNOUNCEMENT`, `ALUMNI_POST`, `COMMUNITY_POST`) while preserving original `authorId`, `author`, `authorRole`, `authorAvatar`, `communityId`, `communityName`. Alumni can pin/unpin own `ALUMNI_POST`; Community managers can pin/unpin own `COMMUNITY_POST`.
4. **Audience & Branch Targeting (`canUserViewAnnouncement`, `getVisibleOfficialAnnouncementsForUser`):**
   - Filtered at the `AppDataContext` provider level (`visibleOfficialAnnouncements`) AND inside `CampusFeed`.
   - `admin`: Sees all announcements regardless of target or status.
   - `student`: Must have `targetAudience` in `['STUDENTS', 'BOTH']` AND `matchesAnyTargetBranch(viewer.department, targetBranches)`.
   - `alumni`: Must have `targetAudience` in `['ALUMNI', 'BOTH']` AND `matchesAnyTargetBranch(viewer.department, targetBranches)`.
   - `community` / other: Only sees `targetAudience === 'BOTH'` AND `targetBranches.includes('ALL')`.
   - **Applies equally to pinned and unpinned announcements.**
5. **Feed Ordering (`sortSharedFeedItems`):**
   1. **Tier 0:** Pinned Official Announcements (most recently pinned first via `pinnedAt`).
   2. **Tier 1:** Other Pinned Posts (`ALUMNI_POST` and `COMMUNITY_POST`, most recently pinned first).
   3. **Tier 2:** Regular unpinned items in reverse chronological order (`createdTimestamp` / `date` / `createdAt`).
6. **Interactions:**
   - **Alumni Posts:** Like (`likedBy`, `likesCount`), Comment (`comments` array; `admin`, comment author, or post author can delete comments).
   - **Community Posts:** Like (`likedBy`, `likesCount`). `commentsCount` exists in data schema (`0`) with **no commenting UI**.
   - **Official Announcements:** No likes or comments UI; supports external `Resource` link, file download, photo, video.
   - **Projects:** Like (`ProjectLikeButton`), Copy Repo, Link to `/projects/:id`, Alumni Support badges.
   - **Questions:** Upvote (deduplicated only in `CampusFeed` component local `Set`, not persisted per user), Link to `/questions`.

---

## 10. Community Workflow

```text
[Student on /communities]
   │ clicks "+ Request New Community"
   ▼
[CommunityRequestModal]
   - Auto-attaches requester (id, name, email, usn, department, year)
   - Validates communityEmail != personal email & unique across users/requests
   - Hashes community password via PBKDF2-SHA256 -> vistara-community-credentials-v1 (active: false)
   - Saves sanitized request (no password) -> vistara-community-requests-v1 (status: PENDING)
   │
   ▼
[Admin on /admin?section=community-requests]
   │ (Self-approval/rejection blocked if requester == admin)
   ├──► APPROVE:
   │      1. Creates Community record in vistara-communities-v1
   │      2. Sets initialManagerId & managers[] = [requester student]
   │      3. Activates credentials in vistara-community-credentials-v1 (active: true, communityId)
   │      4. Updates request -> APPROVED (reviewedBy, reviewedAt, approvedCommunityId)
   │      5. Notifies requester student & writes COMMUNITY_REQUEST_APPROVED audit log
   │
   └──► REJECT (reason >= 5 chars):
          1. Updates request -> REJECTED (rejectionReason, reviewedBy, reviewedAt)
          2. Credentials remain active: false
          3. Notifies requester student & writes COMMUNITY_REQUEST_REJECTED audit log
```

**Post-Approval Access:**
- **Community Dedicated Login (`/login` as `community`):** Uses `communityEmail` + password -> opens `/profile` (`CommunityDashboard`) and `/` (Home Feed).
- **Student Manager Access (`/login` as `student`):** Requester student navigates to `/communities/:id/manage` or clicks `+ Post as Community` on Home Feed; actions execute under the community's identity (`communityName`, `communityLogo`) while tracking `createdByUserId` / `actorId`.

---

## 11. Notifications and Messaging

### 11.1 Notifications (`notifications.js`, `NotificationBell.jsx`, `NotificationsPage.jsx`)
- **Dual Bell UI:**
  - **Navbar Bell (`variant="navbar"`):** Displays pending incoming `peers` (`status === 'incoming'`) with Accept / Decline buttons (not stored in `notificationsByUser`, derived directly from `peers`).
  - **Floating Bell (`variant="floating"`):** Bottom-right button showing recent `notifications` (excluding `connection_request`) with unread badge, mark-as-read, mark-all-read, delete, and "View All" -> `/notifications`.
- **Triggers in `AppDataContext.jsx` (`appendNotifications`):**
  - `adminCreateOfficialAnnouncement` -> notifies targeted active non-suspended `students` & `alumni` matching `targetAudience` and `targetBranches`.
  - `addAlumniPost` -> notifies all `students` (`opportunity` or `announcement`).
  - `addCommunityUpdate` -> notifies active non-suspended `students` (`announcement`).
  - `likeAlumniPost`, `addAlumniPostComment` -> notifies post author (`engagement`).
  - `addProject` -> notifies credited alumni and all students/alumni (`project_interaction`).
  - `likeProject`, `joinProjectAsAlumni` -> notifies project owner.
  - `addQuestion`, `addAnswer` -> notifies alumni (on question) or question author (on answer).
  - `submitHackathonApplication` -> notifies all students (`hackathon_event`).
  - `sendPeerRequest`, `acceptConnectionRequest` -> notifies target user.
  - `sendMessage` -> notifies recipient (`message`).
  - `joinCommunity` -> notifies community account (`community_join_request`).
  - `adminApproveCommunityRequest` / `adminRejectCommunityRequest` -> notifies requester student.
- **Role Filtering:** Alumni notifications strip `hackathon_event`, `/hackathons`, and `/communities` URLs. Community notifications only keep items matching `communityId === currentUser.id` or `/profile` / `/communities/:id` routes. Admins have no inbox (`[]`).
- **Read/Unread & Persistence:** Stored in `vistara-notifications-by-user-v1`. Supports `markNotificationAsRead`, `toggleNotificationRead`, `markAllNotificationsAsRead`, `deleteNotification`. No server push/real-time yet.

### 11.2 Direct Messaging (`MessagesPage.jsx`, `AppDataContext.jsx`)
- **Participants:** 1-to-1 chat between `students` and `alumni` only (`community` and `admin` blocked).
- **Thread Keying:** Canonical `[userId1, userId2].sort().join('__')` in `vistara-messages-by-thread`.
- **Features:** Contact search, role filter (`All`, `Students`, `Alumni`), sort contacts by latest message timestamp, send text message (Enter submits, Shift+Enter newline), delete single message, clear entire thread history.
- **Real-time Status:** **None.** All updates are synchronous local React state + `localStorage` (`storage` event only syncs same-browser tabs).
- **Known Flaws to Fix in Backend:**
  - `clearThreadHistory` deletes the thread key completely, wiping history for **both** participants.
  - `deleteMessage` in `AppDataContext` does not verify `msg.senderId === currentUser.id` (UI-only check).

---

## 12. Backend Requirements

The future **Java 17 + Spring Boot 3 + Maven + PostgreSQL** backend must implement:

1. **Authentication & JWT Security:**
   - Decide and standardize identity provider (Spring Boot custom JWT + BCrypt **or** Supabase Auth JWT Resource Server—see Section 16).
   - Real password verification for **all 4 roles** (`STUDENT`, `ALUMNI`, `COMMUNITY`, `ADMIN`).
   - Account status (`ACTIVE` / `SUSPENDED`) and soft-delete (`deleted_at IS NULL`) enforcement in Spring Security user loading / JWT converter on every request.
2. **Role-Based Access Control (`@EnableMethodSecurity`):**
   - Enforce `ROLE_STUDENT`, `ROLE_ALUMNI`, `ROLE_COMMUNITY`, `ROLE_ADMIN` authorities at controller/service layers.
   - Enforce resource ownership and community manager authorization (`community.initial_manager_id` or `community_managers` join table).
3. **User & Profile Management:**
   - Unified `users` table + `student_profiles` (`certificates`, `experiences`, teammate search), `alumni_profiles` (`job_role`, `company`, `verification_status`, `mentorship_topics`), `admin` metadata.
   - Admin CRUD, explicit role migration, suspend/reactivate, soft delete, and last-active-admin / self-modification guards.
   - Student Verification (`VERIFIED`/`UNVERIFIED`, bulk update) and Alumni Verification (`PENDING`/`APPROVED`/`REJECTED`).
4. **Community Approval Workflow & Dedicated Auth:**
   - `community_requests` lifecycle (`PENDING` -> `APPROVED` / `REJECTED`), self-review prevention, separate `communityEmail` uniqueness check across all users & non-rejected requests.
   - Transactional approval: create `communities` record, activate dedicated community login credentials, assign requester as `CommunityManager`, notify requester, write audit log.
5. **Unified Feed, Announcements & Targeting:**
   - CRUD + Pinning endpoints for Official Announcements, Alumni Posts, and Community Updates.
   - Server-side `targetAudience` (`STUDENTS`, `ALUMNI`, `BOTH`) and `targetBranches` (`ALL` or branch codes) filtering **before returning data to the client** (covering both pinned and unpinned announcements).
   - Server-side `sortSharedFeedItems` ordering or pagination metadata, author identity preservation when Admin pins/unpins, and Admin moderation delete + audit logging.
   - Per-user unique likes (`alumni_post_likes`, `community_update_likes`, `project_likes`) and comment moderation.
6. **Projects, Q&A, Hackathons & Connections:**
   - Projects CRUD + `ProjectAlumniSupport` (`MENTORED_BY`, `GUIDED_BY`, `FUNDED_BY`) restricted to `ALUMNI` non-owners.
   - Questions & Answers (blocking `ALUMNI` from asking questions; unique per-user upvotes).
   - Hackathons & Scoped Applications (`PUBLIC`, `CONNECTIONS`, `DEPARTMENT` visibility + deadline filtering).
   - Bidirectional Peer Connections (`PENDING`, `CONNECTED`) preventing self-requests and duplicate inverse pairs.
7. **File Storage (`FileStorageService`):**
   - Replace Base64 DataURLs with multipart upload endpoints (avatars, student resumes <= 5MB PDF/DOC/DOCX, project images <= 5MB & videos <= 25MB, feed post photos/videos/files, community resources <= 2MB).
8. **Notifications & Messaging:**
   - Persistent `notifications` with role/branch-aware event publishing, read/unread state, and ownership checks.
   - Persistent `direct_messages` with canonical `thread_key`, sender-only deletion, per-user clear history (`hidden_for_sender` / `hidden_for_recipient`), and WebSocket/STOMP or Realtime delivery.
9. **Validation, Error Handling & Tamper-Proof Audit Logging:**
   - Jakarta Bean Validation + `@RestControllerAdvice` structured error responses (`fieldErrors` map compatible with UI forms).
   - Immutable backend `admin_activity_logs` table recording all admin user/verification/community/moderation/announcement actions.

---

## 13. Security Gaps

| Severity | Gap in Current Frontend | Required Backend Fix |
|---|---|---|
| **Critical** | **Client-side auth & `localStorage` trust:** Modifying `vistara-current-user` in DevTools grants instant `ADMIN` or any user impersonation. | Server-side JWT validation + Spring Security `SecurityContext` derived exclusively from verified token & PostgreSQL `users` row. |
| **Critical** | **Member passwords not verified & `DEFAULT_MEMBER_PROFILES` fallback:** `loginAsRole` ignores passwords for students/alumni and silently logs unknown emails in as `Kabir Sharma` / `Aarav Mehta` / `Systems & Cloud Guild`. | Remove preset fallback; verify BCrypt/auth-provider credentials for all accounts on backend. |
| **Critical** | **Client-bundle exposure of `.env.local`:** `VITE_DEV_ADMIN_EMAIL`, `VITE_DEV_ADMIN_SALT`, and `VITE_DEV_ADMIN_HASH` are embedded into the Vite JS bundle in dev. | Remove `VITE_DEV_ADMIN_*` from frontend; provision admin accounts exclusively on backend/DB. |
| **High** | **Frontend-only RBAC & Audience Filtering:** Non-targeted Official Announcements (`vistara-official-announcements-v1`), `vistara-admin-accounts-v1`, `vistara-community-credentials-v1`, and all user emails/USNs reside in browser `localStorage`. | Backend must filter queries per authenticated user and never return credentials, hashes, or unauthorized announcements/records to the client. |
| **High** | **Client-side `RegisterPage` discards password & allows `community` bypass:** Self-registering as `community` skips admin review; passwords aren't sent anywhere. | Route public community creation exclusively through `/communities` request -> admin approval; send password to auth registration endpoint. |
| **High** | **Base64 DataURL file uploads in `localStorage`:** Files/videos/resumes stored as raw `data:` URIs bloat storage, hit quota errors, and risk XSS/SVG/HTML payload injection if not sanitized. | Upload via `multipart/form-data`, validate MIME magic bytes & extensions server-side, store in object storage/filesystem, return safe URLs. |
| **Medium** | **Missing ownership checks in context mutations:** `deleteMessage` does not verify `senderId === currentUser.id`; `clearThreadHistory` deletes the other user's messages; `upvoteQuestion` lacks per-user deduplication in `QuestionsPage`. | Enforce ownership, per-user hide flags, and composite unique keys `(entity_id, user_id)` in PostgreSQL & services. |
| **Medium** | **Client-side PBKDF2 hashing:** Weak client hardware limits iterations and exposes salt/hash structures in browser storage. | Hash passwords exclusively server-side (BCrypt / Argon2id) with TLS in transit. |

---

## 14. Incomplete and Postponed Features

### 14.1 Placeholder Admin Modules (`AdminDashboardPage.jsx`)
- **Dashboard Overview (`section=dashboard`):** Static summary shell only (no live KPI charts or cross-module alerts).
- **Direct Messages (`section=direct-messages`):** Intentional placeholder.
- **Notifications (`section=notifications`):** Intentional placeholder.
- **Content Reports (`section=content-reports`):** Intentional placeholder (no flag/report UI exists on posts/projects/Q&A yet).
- **Analytics (`section=analytics`):** Intentional placeholder.
- **Audit Logs (`section=audit-logs`):** Intentional placeholder (though `adminActivityLogs` is already recorded in `vistara-admin-activity-v1` and viewable inline in subpanels).

### 14.2 Incomplete / Disconnected Frontend Areas
- **Community Join Flow Split:** `joinCommunity` increments `membersCount` immediately AND adds a pending `joinRequests` entry; `leaveCommunity` does not decrement/sync `CommunityDashboard` members; `joined` is a global boolean on the community object rather than per-user.
- **Community Update Comments:** `commentsCount: 0` and `comments: []` exist on `communityUpdates`, but there is no comment UI or handler (unlike `AlumniPostInteractions`).
- **Residual `coordinator` Role References:** `HackathonsPage.jsx` still checks `currentUser?.role === 'coordinator'` for Accept/Reject hackathon application controls, and `canViewScopedPost` grants coordinator override, even though `coordinator` is unreachable via login/register/admin user creation.
- **Unused Components:**
  - `src/components/HackathonTeamMatcher.jsx` (5-pillar skill analyzer + team invite UI) is not mounted on any route/page.
  - `src/components/ProfileCardLinks.jsx` is unused.
- **Unreachable Modals:** `+ Add Student Profile` (`StudentsPage.jsx`) and `+ Add Alumni Profile` (`AlumniPage.jsx`) are gated behind `{!currentUser && ...}` inside `<ProtectedRoute>`.
- **Alumni Post Multi-media Array:** `addAlumniPost` initializes `mediaAttachments: []`, but UI uses singular `photoUrl`, `videoUrl`, `fileAttachment`.

### 14.3 Intentionally Postponed Features
- **Remaining Alumni Frontend Features:** Communities & Hackathons are intentionally hidden/blocked for `ALUMNI`; further alumni-specific features (mentorship booking, referral tracking, etc.) are postponed and **not** immediate backend requirements.

---

## 15. Recommended Backend Integration Sequence

1. **Phase 1 — Core Foundation, Schema & Reference Metadata:**
   - Spring Boot 3 + Java 17 + Maven + PostgreSQL + Flyway + SpringDoc OpenAPI + CORS + global `@RestControllerAdvice` error handling.
   - Seed `13 CAMPUS_BRANCHES` (`GET /api/v1/meta/branches`).
2. **Phase 2 — Authentication, Security & Unified Users:**
   - Unified `users` + `student_profiles` + `alumni_profiles` + `admin` provisioning.
   - Spring Security JWT authentication + `ACTIVE`/`SUSPENDED`/`deleted_at` enforcement + `POST /api/v1/auth/login`, `/register`, `/me`.
3. **Phase 3 — Admin Governance & Verification Workflows:**
   - Admin User Management CRUD, role changes, suspend/reactivate, soft delete, safety guards.
   - Student Verification (single & bulk) & Alumni Verification (`PENDING`/`APPROVED`/`REJECTED`).
   - Immutable `admin_activity_logs` persistence.
4. **Phase 4 — Profiles, Professional Links & File Storage:**
   - `FileStorageService` abstraction (local dev storage / S3 / Supabase Storage).
   - Profile edit, certificates, experiences, resume upload, avatar upload, teammate search status + visibility.
5. **Phase 5 — Directories, Peer Connections & Notifications Subsystem:**
   - Paginated/filtered `/students` & `/alumni`, `/connections` state machine, persistent `/notifications` triggered via Spring Domain Events.
6. **Phase 6 — Community Requests, Dedicated Auth & Community Dashboard:**
   - `community_requests` submission, admin approve/reject, transactional community + credential + manager creation, `/login` support for `COMMUNITY`, 10-section Community Dashboard APIs.
7. **Phase 7 — Unified Home Feed & Official Announcements:**
   - `official_announcements`, `alumni_posts`, `community_updates` CRUD, server-side `targetAudience` & `targetBranches` filtering, 3-tier pinning/sorting, likes & comments, admin moderation.
8. **Phase 8 — Projects, Q&A & Hackathons:**
   - Projects + `ProjectAlumniSupport`, persistent Q&A + per-user upvotes, Hackathons + scoped applications.
9. **Phase 9 — Direct Messaging & Real-Time Delivery:**
   - Persistent `direct_messages` with per-user thread clear flags + WebSocket/STOMP (or chosen real-time transport).

---

## 16. Questions and Unclear Areas Requiring Developer Decisions

Before writing Spring Boot code, please confirm decisions on the following:

1. **Authentication Architecture (Custom Spring Security JWT vs. Supabase Auth):**
   - Older `plan.md` specifies **Supabase Auth + Spring OAuth2 Resource Server + Supabase Realtime**, whereas the current frontend uses **custom credentials (`adminAuth.js` / `communityRequests.js` PBKDF2)** and your prompt specifies **Java 17, Spring Boot 3, Maven, and PostgreSQL**.
   - *Decision needed:* Should Spring Boot own authentication directly (BCrypt passwords + Spring Security issuing JWT access/refresh tokens), or should Supabase Auth be used?
2. **Legacy `COORDINATOR` Role vs. `ADMIN` Role for Hackathons:**
   - `HackathonsPage.jsx` expects `role === 'coordinator'` to Accept/Reject hackathon applications, but the Admin refactor replaced `coordinator` everywhere else.
   - *Decision needed:* Should `ADMIN` review hackathon applications, should `COORDINATOR` be restored as an admin-provisioned role, or are hackathon approvals out of scope for Phase 1?
3. **Community Account Self-Registration vs. Request-Only Flow:**
   - `/communities` implements the Student -> Admin approval workflow (`CommunityRequestModal`), while `/register` still allows selecting `Campus Community` and creating an active community immediately.
   - *Decision needed:* Should `community` be removed from `/register` so all new communities require Admin approval?
4. **Community Join Behaviour (`PENDING_JOIN` vs. Instant Join):**
   - Clicking `Join Community` currently increments `membersCount` immediately **and** inserts a pending item into `CommunityDashboard.joinRequests`.
   - *Decision needed:* Should joining be approval-gated (`PENDING` until manager approves) or instant?
5. **Student USN & Academic Verification Policy:**
   - `/register` currently collects USN only for `alumni`, not `student`, whereas `StudentVerificationPanel` and `MyProfilePage` expect student USNs.
   - *Decision needed:* Should USN be added as a required/optional field on student registration?
6. **File Storage Backend:**
   - Current frontend uses Base64 DataURLs for avatars, resumes (5MB), project images (5MB) & videos (25MB), feed attachments, and community resources (2MB).
   - *Decision needed:* Local filesystem (`./uploads` served by Spring Boot) for development, or cloud object storage (AWS S3 / MinIO / Supabase Storage)?
7. **Direct Messaging Real-Time Transport:**
   - *Decision needed:* Use Spring WebSocket (STOMP over SockJS), Server-Sent Events (SSE), REST polling, or Supabase Realtime?
8. **Admin Placeholder Modules Priority:**
   - `Audit Logs` already has backend-ready data (`adminActivityLogs`) generated by 5 modules, whereas `Direct Messages`, `Notifications`, `Content Reports`, and `Analytics` have no data structures yet.
   - *Decision needed:* Should `audit_logs` be built first alongside User/Community/Announcement APIs, and the other 4 admin modules deferred?
9. **Alumni Postponed Features & Visibility:**
   - Should `PENDING` or `REJECTED` alumni still be permitted to log in and publish posts (as currently allowed in `AppDataContext`), or should posting/directory visibility require `APPROVED` status?
