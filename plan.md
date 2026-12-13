# Vistara Backend Development Plan

> **Purpose:** This file is the execution plan for building the backend of Vistara in controlled, testable phases. The React + Vite frontend already exists. Build the backend to support that frontend; do not rebuild or redesign the frontend.
>
> **Approved architecture:** Java 17 + Spring Boot 3 + Spring Security + Supabase Auth + Supabase PostgreSQL + Spring Data JPA/Hibernate + Flyway + Supabase Realtime for chat.
>
> **Primary requirement source:** `backend requirements.md`. Treat that document as the source for the existing frontend audit, feature behaviour, roles, entity fields, relationships, API contracts and identified frontend gaps. This plan adds the agreed Supabase and Spring Security decisions and defines the order of implementation.

---

## 0. Mandatory Instructions for the Coding Agent

Read this file and `backend requirements.md` before making backend changes.

### 0.1 Work phase by phase

1. Implement **only the phase explicitly requested by the user**. Do not automatically continue to the next phase.
2. Do not implement the entire backend in one pass.
3. Before starting a phase, inspect the existing repository, current source code, database migrations, configuration and the completion status in this file.
4. Reuse existing correct code. Do not overwrite, duplicate or refactor unrelated code without a clear reason.
5. Follow the entity fields, relationships, role permissions and API contracts in `backend requirements.md`, except where this plan explicitly updates them for Supabase.
6. Do not invent new product features. Any proposed schema or behaviour that is not in the requirements must be identified as an architectural addition and explained before implementation.
7. Implement the phase completely, compile the project, run relevant tests and verify the APIs before marking it complete.
8. Update the phase checklist in this file only after the acceptance criteria pass. Record incomplete tasks and known issues honestly.
9. Stop at the end of the requested phase and report: files created/changed, migrations added, APIs implemented, tests run, test results, configuration still required from the user, and the exact next phase.
10. Never expose credentials. Do not place Supabase database passwords, JWT secrets, service-role keys or other secrets in source control, frontend variables or logs.

### 0.2 Protect the existing frontend

- The frontend is already developed. Do not rebuild it.
- Do not alter frontend UI, routes or behaviour as part of backend phases unless a documented integration gap makes a small change essential.
- When frontend changes are necessary, explain why and keep them limited to API integration or a confirmed mismatch.
- Preserve the existing route and component structure described in `backend requirements.md`.

### 0.3 Development style

- Use Java 17-compatible code and Spring Boot 3.x.
- Use Maven, not Gradle.
- Use a conventional layered architecture: Controller → Service → Repository → PostgreSQL.
- Keep business logic in services, not controllers or entities.
- Use request/response DTOs. Do not expose JPA entities directly from controllers.
- Use `@Transactional` for multi-step database operations.
- Use Bean Validation for request validation.
- Prefer readable, maintainable code over unnecessary abstractions.
- Add tests as each feature is implemented; do not postpone all testing until the end.

---

## 1. Project Overview and Scope

Vistara is a university campus and alumni networking platform for Bapuji Institute of Engineering and Technology (BIET). It connects current students, alumni, campus communities and coordinators.

The existing frontend includes:

- Student and alumni registration/login screens and profile pages.
- Alumni and student directories with search and filters.
- Peer/mentor connection requests.
- Alumni posts, opportunities and a unified campus feed.
- Student project showcases and alumni project support.
- Campus Q&A.
- Campus communities and a community-management dashboard.
- Hackathons, team applications and coordinator review flows.
- One-to-one direct messaging.
- Notifications and global search.

The existing frontend currently relies on React state, `localStorage`, `sessionStorage` and mock seed data. Backend implementation must replace those data operations with persistent APIs while preserving the current user experience.

### 1.1 User roles

The application roles are stored in Vistara's own PostgreSQL `users` table:

- `STUDENT`
- `ALUMNI`
- `COMMUNITY`
- `COORDINATOR`

Do not introduce an `ADMIN` role unless the project owner explicitly approves it. Coordinator accounts are provisioned securely; they must not be available through public self-registration by default.

### 1.2 Important reference data

The frontend currently defines 13 campus branches. Preserve the exact branch codes and labels from `src/data/mockData.js` and expose them through `GET /api/v1/meta/branches`.

The existing tag and enum values in `backend requirements.md` must be preserved, including:

- Alumni post tags: `Internship`, `Job Opening`, `Referral`, `Mentorship`, `AMA / Workshop`, `Research`, `Project Guidance`, `Career Advice`.
- Project contribution types (display labels, not application roles): `MENTORED_BY`, `GUIDED_BY`, `FUNDED_BY`.
- Visibility modes: `PUBLIC`, `CONNECTIONS`, `DEPARTMENT`.
- Q&A tags and the statuses documented for community and hackathon modules.

---

## 2. Approved Technology and Architecture

| Concern | Technology / responsibility |
|---|---|
| Frontend | Existing React 18 + Vite application |
| Identity and credentials | Supabase Auth |
| Backend | Java 17 + Spring Boot 3.x |
| Backend security | Spring Security OAuth2 Resource Server / JWT support |
| Application roles | Vistara `users` table in PostgreSQL |
| Database | Supabase-managed PostgreSQL |
| ORM | Spring Data JPA + Hibernate |
| Schema migrations | Flyway |
| API documentation | springdoc OpenAPI / Swagger UI |
| Realtime chat delivery | Supabase Realtime private Broadcast channels |
| File storage | Behind a `FileStorageService` abstraction; decide local development and production provider before implementing uploads |
| Build | Maven |
| Testing | JUnit 5, Mockito, Spring Boot Test, MockMvc and Testcontainers where practical |

### 2.1 Component responsibilities

**Supabase Auth**
- Handles sign-up, sign-in, password storage/hashing, session management, access-token issuance, token refresh and sign-out.
- The frontend uses the Supabase JavaScript client for Auth.
- Supabase Auth identifies the person. It does not decide what that person may do inside Vistara.

**Spring Boot**
- Owns Vistara business logic and all application REST APIs.
- Enforces role permissions, ownership checks, visibility rules and validation.
- Creates and updates Vistara profile/application records.
- Writes chat messages to PostgreSQL.
- Does not generate a second application JWT and does not store user passwords.

**Spring Security**
- Validates Supabase-issued bearer JWTs on protected REST requests.
- Establishes the authenticated principal and `SecurityContext`.
- Loads the Vistara application user and role from PostgreSQL.
- Converts the database role into `GrantedAuthority`, such as `ROLE_STUDENT`.
- Enforces access using `@PreAuthorize`, request matchers and service-level ownership checks.

**Supabase PostgreSQL**
- Stores Vistara application entities and relationships.
- Is accessed by Spring Boot through JDBC/JPA for business operations.
- Also supports Supabase Auth and Realtime infrastructure managed by Supabase. Do not create or modify Supabase-managed schemas casually.

**Supabase Realtime**
- Delivers chat events to connected frontend clients over Realtime WebSocket channels.
- Is not the source of truth for message history. Messages must first be persisted in PostgreSQL.
- Uses private channel authorization; never broadcast private message content to public channels.

### 2.2 High-level architecture

```mermaid
flowchart TD
    FE[React + Vite frontend]
    AUTH[Supabase Auth]
    SB[Spring Boot API]
    SEC[Spring Security JWT validation]
    DB[(Supabase PostgreSQL)]
    RT[Supabase Realtime private Broadcast]

    FE -->|Sign up / sign in| AUTH
    AUTH -->|Supabase access JWT| FE
    FE -->|Bearer JWT REST calls| SB
    SB --> SEC
    SEC -->|Resolve Supabase subject and load Vistara role| DB
    SB -->|JPA / JDBC business operations| DB
    DB -->|Message insert trigger / broadcast event| RT
    RT -->|Authorized private WebSocket event| FE
```

---

## 3. Critical Authentication and Authorization Design

This section overrides the custom JWT/password-authentication approach in the original backend blueprint.

### 3.1 Supabase Auth is the identity provider

Use Supabase Auth for credentials and sessions. Do **not** implement these in Spring Boot:

- Password storage or BCrypt password verification.
- A custom login endpoint that verifies passwords.
- A custom access-token issuer or `JwtTokenProvider` that creates Vistara JWTs.
- A Vistara refresh-token table for Supabase sessions.
- A custom password-reset implementation.

Supabase Auth handles those responsibilities. The frontend obtains the current Supabase access token and sends it to Spring Boot as:

```http
Authorization: Bearer <SUPABASE_ACCESS_TOKEN>
```

Spring Boot must never trust a user ID, role, `senderId`, `ownerId` or similar security-sensitive value merely because the frontend sends it in JSON.

### 3.2 Keep a separate Vistara user record

Create/maintain an application-owned `users` table with at least:

| Column | Purpose |
|---|---|
| `id` | Vistara internal UUID primary key; referenced by all application entities |
| `auth_user_id` | Supabase Auth user UUID (`sub` claim); unique and not null for provisioned accounts |
| `email` | Application email, unique and not null |
| `name` | Display name |
| `role` | Vistara enum: `STUDENT`, `ALUMNI`, `COMMUNITY`, `COORDINATOR` |
| `department` | Campus branch, nullable where not applicable |
| `is_active` | Whether the Vistara account may use the application |
| `created_at`, `updated_at` | Audit timestamps |

Keep `users.id` separate from `auth_user_id`. All Vistara foreign keys must reference the internal `users.id`, not Supabase's `auth.users.id`.

Store the Supabase UUID in `auth_user_id`. Do not create a JPA entity for Supabase's managed `auth.users` table. A database foreign key to `auth.users` is optional and must only be added if it is compatible with the project's migration permissions and lifecycle strategy; the application-level unique mapping is required regardless.

Never store passwords in the Vistara `users` table.

### 3.3 Exact Spring Security request flow

Use Spring Security OAuth2 Resource Server support rather than writing a custom JWT filter from scratch.

For each protected REST request:

1. `BearerTokenAuthenticationFilter` extracts the Supabase bearer token.
2. Spring Security's `JwtAuthenticationProvider` validates the token signature and registered claims through a configured `JwtDecoder`.
3. Configure the Supabase issuer and JWKS/public-key discovery endpoint. Prefer Supabase asymmetric signing keys so the backend can verify signatures using public keys and support key rotation. Do not implement cryptographic JWT verification manually.
4. A custom `JwtAuthenticationConverter` (or equivalent supported converter/provider integration) reads the JWT `sub` claim.
5. Use `sub` to query `users.auth_user_id` in Vistara PostgreSQL.
6. Reject the request if no Vistara user exists, the account is inactive, or the identity cannot be mapped.
7. Load the Vistara `role` from PostgreSQL and map it to `ROLE_STUDENT`, `ROLE_ALUMNI`, `ROLE_COMMUNITY` or `ROLE_COORDINATOR`.
8. Build the authenticated Vistara principal and place the result in Spring Security's `SecurityContext`.
9. Controllers/services use the same Spring Security mechanisms as a conventional Spring Boot application.

**Important:** Supabase's JWT `role` claim commonly identifies the Postgres access role (for example, `authenticated`). It is not Vistara's business role. Do not map that claim to `ROLE_STUDENT` or `ROLE_ALUMNI`. The Vistara role must come from the Vistara `users` row.

Because the role is loaded from PostgreSQL on each authenticated request, changing an account's Vistara role or setting `is_active = false` takes effect on the next request, subject to the current request already in progress. Do not add role caching in the first implementation. Consider caching only later, with an explicit invalidation strategy.

### 3.4 Authorities and method security

Enable method security:

```java
@EnableMethodSecurity
```

Use the familiar annotations:

```java
@PreAuthorize("hasRole('ALUMNI')")
@PostMapping("/alumni-posts")
public ResponseEntity<AlumniPostDto> createPost(
        @Valid @RequestBody CreateAlumniPostRequest request) {
    // Delegate to service.
}
```

Use `hasRole('ALUMNI')` with authorities named `ROLE_ALUMNI`. Apply ownership checks inside services as well; a role annotation alone does not establish record ownership.

The Spring Security `AuthenticationProvider` in this design validates a Supabase JWT. This is not the same password-authentication flow as `DaoAuthenticationProvider` + `UserDetailsService`. Do not implement a second password provider for Supabase users.

### 3.5 Registration and provisioning flow

The frontend registration page currently has gaps: the password is validated but omitted from the mocked registration operation, and the student USN field is missing. Integrate it as follows without storing the password in Spring Boot:

1. React calls Supabase Auth `signUp` with email and password.
2. If email confirmation is enabled, the user completes the confirmation flow and establishes a valid Supabase session before provisioning the Vistara account.
3. Once the frontend has a valid Supabase access token, it calls an authenticated backend onboarding endpoint, recommended as `POST /api/v1/auth/provision`, with the application profile fields (name, requested self-service role, department, USN/graduation year and other required profile values).
4. Spring Boot validates the JWT and obtains the authenticated Supabase subject from `sub`. It must not accept `auth_user_id` from the request body.
5. Spring Boot validates the requested registration role against the allowed self-service roles (`STUDENT`, `ALUMNI`, `COMMUNITY`), validates the supplied profile data and any required university eligibility rules, and creates the Vistara `users` row plus the corresponding profile/community row in one transaction.
6. `COORDINATOR` accounts are seeded or provisioned through a controlled backend/admin process. Never allow a public request to create a coordinator.
7. `GET /api/v1/auth/me` returns the authenticated Vistara user and profile data.

If the Supabase sign-up flow does not return a session because email confirmation is required, do not attempt to provision without a valid authenticated JWT. Provision after the user confirms their email and signs in.

The requested role is not trusted from Supabase `user_metadata` or from arbitrary frontend claims. Role assignment is validated by Spring Boot and stored in the Vistara database. Decide and document the university's student/alumni verification process before enabling unrestricted production registration.

### 3.6 Login, refresh and logout

- Login: frontend uses Supabase Auth `signInWithPassword`; Spring Boot does not receive or verify the password.
- Refresh: frontend uses Supabase's session refresh mechanism. Do not build a separate Vistara refresh-token endpoint/table.
- Logout: frontend calls Supabase Auth `signOut`. Protected backend access still depends on valid JWT lifetime and Vistara `is_active`/role checks; do not claim a previously issued self-contained access JWT is instantly invalidated unless an explicit revocation mechanism is implemented.
- `/api/v1/auth/me`: protected backend endpoint that returns the Vistara application profile mapped to the Supabase identity.

### 3.7 Security checklist

- Validate signature, issuer, expiry and expected audience/claims according to the actual Supabase project configuration.
- Prefer asymmetric JWT signing and JWKS-based verification; support key rotation.
- Keep database credentials and any Supabase secret/service-role key on the backend only.
- The Supabase publishable/anon key may be used by the frontend as intended by Supabase; it is not a substitute for RLS.
- Never expose service-role credentials in `VITE_` variables.
- Enforce Vistara role checks and ownership checks in Spring Boot.
- Do not trust frontend route guards as security controls.
- Use HTTPS outside local development.
- Add rate limits or abuse controls for sensitive public/authenticated endpoints before production.

---

## 4. Supabase PostgreSQL and Database Rules

### 4.1 Connection and persistence

- Use the PostgreSQL JDBC driver with Spring Data JPA/Hibernate.
- Configure the JDBC connection using the exact connection details from the Supabase Dashboard's **Connect** dialog. Do not guess the pooler host, username or port.
- Enable SSL for remote database connections.
- For a persistent Spring Boot service, prefer a direct PostgreSQL connection when the deployment network supports IPv6 (or the project's IPv4 add-on). If the backend deployment is IPv4-only, use Supabase's **shared session pooler**.
- Do not choose the shared transaction pooler by default for a long-running Hibernate/JPA backend. Transaction pooling has session-state and prepared-statement limitations; use it only if the deployment architecture requires it and the JDBC/Hibernate settings are deliberately configured for those limitations.
- Configure HikariCP pool sizes according to the Supabase project's connection limits and deployment instance count. Do not use unbounded connection pools.
- Flyway migrations should run through a connection mode that supports the migration operation reliably, preferably the direct connection or session mode.

### 4.2 Database ownership and schema

- Keep Vistara application tables in the `public` schema unless a strong reason justifies another schema.
- Use Flyway as the source of truth for application schema changes.
- Do not manually change production tables in the dashboard without adding the matching Flyway migration to the repository.
- Do not ask Hibernate to create/update production schema. Use `spring.jpa.hibernate.ddl-auto=validate` (or an equivalent validation-only setting) once migrations are established.
- Use UUID primary keys for application entities, consistent with `backend requirements.md`.
- Define foreign keys, unique constraints, check constraints and indexes in Flyway SQL migrations.
- Add `created_at` and `updated_at` consistently where appropriate.
- Use transactions for related inserts/updates and for counter changes.

### 4.3 JPA connection and Row Level Security distinction

Spring Boot's server-side JDBC connection is an application/database credential connection, not automatically the current end-user's Supabase Auth session. Therefore:

- Do not assume `auth.uid()` inside PostgreSQL automatically represents the current HTTP user for JPA requests.
- Spring Security and Spring Boot services are the primary authorization boundary for REST operations.
- Use a least-privilege database role for the application where practical. Avoid running routine application queries as a database superuser.
- Configure RLS for tables exposed to Supabase client APIs and for Realtime subscriptions. Realtime clients authenticate with their Supabase user JWT, so policies can map `auth.uid()` to `public.users.auth_user_id`.
- Treat RLS as an additional database/realtime boundary, not a replacement for Spring Security authorization.
- Never expose direct frontend Data API access to application tables unless it is explicitly designed, protected by RLS and documented. Normal Vistara business writes should go through Spring Boot.

### 4.4 Flyway migration plan

Use ordered migrations, for example:

```text
src/main/resources/db/migration/
  V1__create_core_users_and_profiles.sql
  V2__create_connections_and_notifications.sql
  V3__create_posts_projects_and_questions.sql
  V4__create_communities_and_dashboard.sql
  V5__create_hackathons.sql
  V6__create_messaging_and_realtime_support.sql
  V7__add_indexes_constraints_and_rls.sql
```

The exact migration split may change as phases are implemented. Never edit a migration already applied to a shared database; create a new migration.

### 4.5 Suggested environment variables

Use environment variables or local untracked configuration. Names may be adjusted consistently, but secrets must never be committed.

```properties
# Spring
SPRING_PROFILES_ACTIVE=local
SERVER_PORT=8080

# Supabase PostgreSQL JDBC connection copied from Dashboard > Connect
SPRING_DATASOURCE_URL=jdbc:postgresql://<HOST>:<PORT>/<DATABASE>?sslmode=require
SPRING_DATASOURCE_USERNAME=<DATABASE_USERNAME>
SPRING_DATASOURCE_PASSWORD=<DATABASE_PASSWORD>

# Supabase Auth JWT validation
SUPABASE_ISSUER_URI=https://<PROJECT_REF>.supabase.co/auth/v1
SUPABASE_JWKS_URI=https://<PROJECT_REF>.supabase.co/auth/v1/.well-known/jwks.json
SUPABASE_EXPECTED_AUDIENCE=authenticated

# CORS
APP_CORS_ALLOWED_ORIGINS=http://localhost:5173

# Supabase Storage, only if selected for uploads
SUPABASE_URL=https://<PROJECT_REF>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<PUBLIC_KEY_IF_REQUIRED_BY_SERVER_CLIENT>
SUPABASE_SECRET_KEY=<SERVER_ONLY_SECRET_IF_REQUIRED>
SUPABASE_STORAGE_BUCKET=<BUCKET_NAME>

# Local file storage alternative
APP_STORAGE_LOCAL_DIR=./uploads
```

Use the actual issuer/audience claims from a Supabase access token and project configuration. Confirm the JWKS URL and signing-key mode in the Supabase dashboard before finalizing JWT decoder configuration. The variables above are names/placeholders, not real credentials.

---

## 5. Domain Model and Entity Inventory

The complete attributes, types, constraints and relationship details are in `backend requirements.md`. Implement them in the phases below. Do not omit entities simply because a page currently uses mock data.

### 5.1 Identity and profiles

- `User` — Vistara identity; add `auth_user_id` for the Supabase Auth mapping.
- `StudentProfile` — student-specific academic, skill, resume and teammate-search data.
- `StudentCertificate` — one student profile has many certificates.
- `StudentExperience` — one student profile has many experience records.
- `AlumniProfile` — alumni career, company, graduation and mentorship data.
- `RefreshToken` — **do not implement** for Supabase Auth sessions.

Relationships: one `User` has at most one role-specific StudentProfile, AlumniProfile or Community record as applicable. A Community account owns one Community. Child profile records reference the relevant internal Vistara user/profile ID.

### 5.2 Connections, messaging and notifications

- `Connection` — requester/recipient relationship with pending or connected state.
- `DirectMessage` — one-to-one message; preserve sender, recipient, canonical thread key and per-user hide/clear-history behaviour from the requirements.
- `Notification` — recipient-scoped notifications with actor, type, title, description, target and read state.

For Realtime, use a private per-user channel (see Phase 9) so a recipient only subscribes to their own message event stream. Do not expose message history by broadcasting to a public channel.

### 5.3 Alumni posts, projects and Q&A

- `AlumniPost`
- `AlumniPostLike` — unique post/user pair.
- `AlumniPostComment`
- `Project`
- `ProjectLike` — unique project/user pair.
- `ProjectAlumniSupport` — association entity linking one registered alumnus to one project, with a `ProjectSupportType` contribution value. See the explicit project-contribution rules below; those rules override the older nullable external-alumni attribution and `roleType` wording in `backend requirements.md`.
- `Question`
- `QuestionUpvote` — unique question/user pair.
- `QuestionAnswer`

### 5.4 Communities and community dashboard

- `Community`
- `CommunityMember`
- `CommunityAnnouncement`
- `CommunityUpdate`
- `CommunityUpdateLike`
- `CommunityEvent`
- `CommunityEventRegistration`
- `CommunityTask`
- `CommunityDiscussion`
- `CommunityResource`
- `CommunityMeeting`
- `CommunityActivityLog`

Use `CommunityEvent` as the single source of truth for both dashboard-managed events and public community upcoming-event listings.

### 5.5 Hackathons

- `Hackathon`
- `HackathonApplication`

Do not add `HackathonTeamInvite` unless the currently unused `HackathonTeamMatcher` feature is explicitly approved for integration.

### 5.6 Project alumni contribution model (authoritative decision)

The project card's **Join Project (Mentor / Guide / Fund)** action is an action available from the alumni perspective. It lets an authenticated alumnus join a student's/member's project and select how they will contribute. The selected value is displayed publicly as a contribution tag, for example `Mentored by Ananya Sen`.

These values are **not application roles**, Spring Security authorities, project-owner permissions or approval states. They are contribution classifications stored on the relationship between a project and an alumnus.

#### Enum

```java
public enum ProjectSupportType {
    MENTORED_BY,
    GUIDED_BY,
    FUNDED_BY
}
```

Persist the enum as a string (`@Enumerated(EnumType.STRING)`), never as an ordinal. In PostgreSQL, use a `VARCHAR(30)` column with a `CHECK` constraint permitting only the three enum values.

#### `ProjectAlumniSupport` association entity

Keep the existing entity/table naming for compatibility with the current requirements and API domain. Use these fields:

| Field | Type | Rule |
|---|---|---|
| `id` | UUID | Primary key |
| `project_id` | UUID | Required FK to `projects.id`, cascade delete with project |
| `alumni_user_id` | UUID | Required FK to Vistara `users.id`; must reference a user whose application role is `ALUMNI` |
| `support_type` | VARCHAR(30) | Required; one of the `ProjectSupportType` values |
| `joined_at` | TIMESTAMPTZ | Required, set by backend |
| `updated_at` | TIMESTAMPTZ | Required, updated when contribution type changes |

Add `UNIQUE (project_id, alumni_user_id)`. This means one alumnus has one current contribution type per project. The same alumnus may contribute to many projects, and one project may have many alumni contributors. If the alumnus changes their contribution type, update the existing row rather than inserting a duplicate row.

Do **not** include `alumni_name`, `company` or `job_role` as duplicated identity fields for this flow. Resolve the alumnus's display name and any public profile summary through the `users` / `alumni_profiles` relationship. External or unregistered alumni attribution is out of scope for this implementation unless separately approved.

#### Workflow and authorization

1. Only a logged-in user whose Vistara role loaded from PostgreSQL is `ALUMNI` may use the Join Project action.
2. The authenticated alumnus must not be the project owner. Reject self-joining with `403` or a clearly documented domain error.
3. The frontend submits only `supportType`; the backend derives `alumni_user_id` from the authenticated Spring Security principal and `project_id` from the path.
4. Joining creates a contribution row immediately. There is **no pending/approved/rejected workflow**, no `SupportStatus` enum and no owner approval step.
5. If the same alumnus joins again with a different support type, update the existing row. If they submit the same type again, return the current contribution without creating a duplicate.
6. Leaving the project deletes only the current alumnus's contribution row. It must not delete the project or other alumni contributions.
7. Notify the project owner after a new contribution is created. Avoid creating a duplicate notification for an idempotent repeat request or a simple type change unless the product later requires that behaviour.
8. Project create/update requests must not accept an `alumniSupport` collection. Contribution records are managed only through the dedicated alumni-support endpoints.
9. Project list/detail responses include the contribution collection needed to render public tags, including alumnus ID, display name and support type. Map enum values to the exact user-facing labels (`Mentored by`, `Guided by`, `Funded by`) in the response or frontend presentation layer.

#### API contract for the contribution action

```http
POST /api/v1/projects/{projectId}/alumni-support
Content-Type: application/json
Authorization: Bearer <SUPABASE_ACCESS_TOKEN>
```

```json
{
  "supportType": "MENTORED_BY"
}
```

The endpoint creates or updates the authenticated alumnus's contribution for that project. It must not accept `alumniUserId`, `alumniId`, `alumniName`, `ownerId` or a status from the client.

```http
DELETE /api/v1/projects/{projectId}/alumni-support
```

This removes the authenticated alumnus's own contribution. It does not accept a target alumnus ID.

#### Required tests

- A `STUDENT`, `COMMUNITY` or `COORDINATOR` cannot join as an alumnus.
- An alumnus cannot join their own project.
- A valid alumnus can join another user's project.
- A project can have multiple alumni contributors.
- One alumnus can contribute to multiple projects.
- Repeated join requests do not create duplicate rows.
- Changing `supportType` updates the existing row.
- Leaving removes only the caller's row.
- Project list/detail displays only persisted contribution records and correct alumnus names.
- Project creation/update cannot inject or spoof alumni contributions.

### 5.7 Database design rules

- Use composite primary keys or unique constraints for likes and upvotes so one user cannot create duplicate reactions.
- Prevent duplicate/inverse connection pairs.
- Prevent duplicate community membership for the same community/user.
- Prevent duplicate event registrations according to the email/user rule in the requirements.
- Store message ownership explicitly and support clearing a thread for one participant without deleting the other participant's history.
- Use database constraints as well as service validation.
- Avoid storing denormalized counts unless there is a clear read-performance reason; if counters are stored, update them transactionally and test for consistency.
- Avoid eager-loading large object graphs. Use DTO projections and pagination for directories/feed/search.

---

## 6. Phase-by-Phase Implementation Roadmap

The project must be delivered in the following order. Dependencies are intentional: implement connections before visibility rules that depend on connections, and implement notification infrastructure before modules that generate notifications.

### Phase 0 — Requirement Finalization and Repository Audit

**Objective:** Confirm the implementation baseline before generating backend code.

**Tasks:**

1. Inspect the complete repository and identify the frontend root and current project structure.
2. Read `backend requirements.md` from beginning to end.
3. Confirm the exact 13 campus branch definitions from the frontend constants.
4. Confirm all four Vistara roles and the role capability matrix.
5. Resolve or record the following known gaps:
   - Registration currently validates a password but the mocked registration path does not send it to an auth provider; Supabase Auth will own password submission.
   - Student registration lacks a USN field in the current UI, despite student profile requirements. Plan a limited frontend integration change or a documented onboarding step.
   - Coordinator has no public login/register option. Provision coordinator accounts securely; do not offer coordinator self-registration.
   - Community join behaviour is inconsistent in the mock frontend. Use `PENDING_JOIN` until the community owner approves, because the dashboard has an approve/decline workflow.
   - Community update comments have a count but no comment UI. Do not build comment APIs until the feature is approved.
   - Public community event data and dashboard events must be unified through `CommunityEvent`.
   - Q&A and community update likes are not consistently tracked in the mock frontend. Backend must enforce one reaction per user.
   - Alumni project publishing currently appears enabled. Preserve it unless the product owner changes the rule.
   - Project contribution attribution is resolved: a registered alumnus joins directly, selects one `ProjectSupportType`, and the public contribution tag appears immediately; no approval workflow or external/unregistered alumni crediting is included.
   - Confirm whether university email/USN/graduate verification is required before production registration.
   - The unused `HackathonTeamMatcher` must not be treated as a required backend feature unless wired into the frontend.
6. Confirm Supabase project exists, database connectivity details are available, Auth email confirmation settings are understood, and Realtime can be enabled.
7. Produce a concise implementation checklist and record any unresolved business decisions.

**Deliverables:** Repository audit, resolved assumptions, approved phase plan. No business feature implementation in this phase.

**Acceptance criteria:** The agent can describe the existing project structure, roles, core modules, major data dependencies and unresolved decisions without guessing.

- [ ] Phase 0 complete

### Phase 1 — Spring Boot Foundation and Supabase PostgreSQL Connectivity

**Objective:** Create a clean Java backend that starts and connects safely to the Supabase PostgreSQL database.

**Tasks:**

1. Create/configure a Maven Spring Boot 3 project compatible with Java 17.
2. Add only the dependencies needed for the foundation: Spring Web, Spring Data JPA, PostgreSQL JDBC driver, Spring Security, Validation, Flyway, Actuator and springdoc OpenAPI. Add Lombok/MapStruct only if useful and configured correctly.
3. Configure profiles for local/development and production.
4. Configure PostgreSQL JDBC using Supabase connection information from the Dashboard.
5. Configure SSL and a bounded HikariCP connection pool.
6. Select the connection type according to the backend runtime: direct connection if supported by the deployment network; otherwise shared session pooler for a persistent IPv4-only backend. Avoid transaction pooling as the default for Hibernate/JPA.
7. Configure Flyway and create the first minimal migration. Ensure Flyway owns application schema changes.
8. Configure Hibernate schema validation instead of schema auto-generation in shared/production environments.
9. Add CORS configuration for the existing Vite origin.
10. Add a consistent API error structure and `@RestControllerAdvice` foundation.
11. Add Actuator health endpoint and Swagger/OpenAPI.
12. Implement public `GET /api/v1/meta/branches` using the exact frontend branch constants.
13. Add a basic integration test that verifies the application can connect to the configured database and execute a query.

**Completion criteria:**
- Backend starts using Java 17.
- Maven build succeeds.
- Supabase PostgreSQL connection succeeds.
- Flyway applies migrations successfully.
- Swagger UI and health check work.
- CORS allows the existing local frontend origin.
- Branch API returns all expected branch values.
- No secrets are committed.

**Do not implement:** Authentication, full domain entities, business modules or frontend redesign.

- [ ] Phase 1 complete

### Phase 2 — Supabase Auth Integration and Spring Security Authorization

**Objective:** Integrate Supabase identity while keeping Vistara authorization under Spring Security and PostgreSQL control.

**Entities:** `User`, `StudentProfile`, `AlumniProfile`, and `Community` (the role-specific profile records needed for provisioning). Add `auth_user_id` to `User`. Do not create a password column or refresh-token table for Supabase sessions.

**Tasks:**

1. Configure Spring Security as an OAuth2 Resource Server for Supabase-issued JWTs.
2. Configure the issuer URI and JWKS/public-key verification endpoint from the Supabase project.
3. Validate signature, issuer, expiration and the expected audience/claims using Spring Security's JWT support.
4. Configure asymmetric signing keys in Supabase where available; never implement signature verification manually.
5. Implement a Vistara authenticated principal containing internal Vistara user ID, Supabase Auth user ID, email and application role.
6. Implement a custom `JwtAuthenticationConverter` or equivalent supported integration that:
   - Reads the validated JWT `sub`.
   - Loads `User` using `auth_user_id` from PostgreSQL.
   - Rejects unknown or inactive Vistara accounts.
   - Maps the database `role` to a `ROLE_*` authority.
7. Ensure the Vistara role comes from PostgreSQL, not Supabase's JWT `role` claim and not frontend metadata.
8. Enable method security and create the four role authorities.
9. Implement secure `POST /api/v1/auth/provision` for first-time Vistara application account/profile creation after the user has a valid Supabase Auth session.
10. Implement `GET /api/v1/auth/me` to return the current Vistara user/profile DTO.
11. Implement coordinator provisioning through a controlled seed/admin process only; no public coordinator registration.
12. Validate role-specific registration fields and prevent duplicate `auth_user_id`, email and USN.
13. Implement common `401` and `403` responses.
14. Test JWT verification with real Supabase development tokens and test invalid, expired, unknown-user and inactive-user cases.

**Important implementation details:**
- The frontend calls Supabase Auth SDK sign-up/sign-in and obtains the Supabase access token.
- The frontend sends that access token to Spring Boot as a Bearer token.
- When email confirmation is enabled, provision the Vistara account only after the user has confirmed their email and has a valid authenticated session.
- Supabase handles password hashing and refresh sessions. Spring Boot must not receive or store the user's raw password.
- Spring Security's JWT authentication provider validates the bearer JWT. A converter/principal-loading component retrieves the Vistara role from PostgreSQL. This is not a custom password `DaoAuthenticationProvider` flow.

**Completion criteria:**
- Student, alumni and community accounts can be provisioned through the intended Supabase Auth flow.
- Coordinator accounts can be provisioned securely outside public registration.
- Spring Security validates Supabase JWTs.
- Vistara role and active status are loaded from PostgreSQL.
- `@PreAuthorize("hasRole('ALUMNI')")` and other role annotations work.
- Unknown/inactive users are rejected.
- Role changes in the database are reflected on the next authenticated request.
- No password or custom refresh-token storage exists in Vistara.

- [ ] Phase 2 complete

### Phase 3 — Profiles, Professional Links and File Storage

**Objective:** Replace profile-related mock/local-storage persistence with backend APIs.

**Entities:** `StudentProfile`, `StudentCertificate`, `StudentExperience`, `AlumniProfile`, and file metadata as required by the selected storage implementation.

**Tasks:**

1. Implement current-user profile retrieval and update.
2. Implement student profile update: name, USN, department, academic year, bio, skills and interests.
3. Implement certificate CRUD and experience CRUD for students.
4. Implement alumni profile update: job role, company, location, graduation year, skills and mentorship topics.
5. Implement professional-link updates and URL validation for LinkedIn, GitHub and portfolio URLs.
6. Implement student resume upload and resume metadata update.
7. Implement avatar, project image/video, alumni post media and community resource upload through a `FileStorageService` abstraction.
8. Enforce file size and MIME/type restrictions from `backend requirements.md`, including resume/image, project video and community resource limits.
9. Implement teammate availability, preferred track, note, deadline and visibility settings.
10. Enforce ownership: a user can update only their own profile and upload only their own resume. Alumni cannot use student resume upload.
11. Use stored file URLs, not base64 DataURLs, in business entity records.
12. Keep the storage provider behind an interface so local development storage can be replaced by Supabase Storage or another object store without rewriting domain modules. Confirm the production storage provider before deployment.

**APIs:**

```http
GET   /api/v1/auth/me
PUT   /api/v1/users/me/profile
PATCH /api/v1/users/me/professional-links
POST  /api/v1/students/{id}/resume
PATCH /api/v1/students/me/teammate-status
POST  /api/v1/files/upload
```

**Completion criteria:** Existing student/alumni profile features persist in PostgreSQL, ownership checks work, uploads enforce limits and the frontend receives URL-based file metadata.

- [ ] Phase 3 complete

### Phase 4 — Student/Alumni Directories and Connections

**Objective:** Enable users to discover one another and create mentor/peer connections.

**Entities:** `Connection` and the profile entities from earlier phases.

**Tasks:**

1. Implement paginated student directory and student detail APIs.
2. Implement paginated alumni directory and alumni detail APIs.
3. Support search by name/skills and the department/branch/year filters required by the frontend.
4. Implement branch matching using both branch code and full branch name.
5. Apply teammate visibility rules server-side:
   - `PUBLIC`: visible to permitted roles.
   - `CONNECTIONS`: visible only to connected users, owner and permitted coordinator.
   - `DEPARTMENT`: visible only to matching departments, owner and permitted coordinator.
6. Expire or hide teammate requests whose deadline is before the current date in `Asia/Kolkata`.
7. Implement connection request, accept, decline, cancel and remove operations.
8. Prevent self-requests and duplicate/inverse duplicate requests.
9. Use a transaction-safe connection state transition.
10. Return connection status for directory/profile cards.

**APIs:**

```http
GET    /api/v1/students
GET    /api/v1/students/{id}
GET    /api/v1/alumni
GET    /api/v1/alumni/{id}
GET    /api/v1/connections
POST   /api/v1/connections/requests/{targetUserId}
POST   /api/v1/connections/requests/{requesterId}/accept
DELETE /api/v1/connections/{targetUserId}
```

**Completion criteria:** Directory search/filter/pagination works; all connection transitions work; visibility is enforced by the backend and is covered by tests.

- [ ] Phase 4 complete

### Phase 5 — Notification Infrastructure

**Objective:** Build a reusable notification subsystem before completing the modules that generate notifications.

**Entity:** `Notification`.

**Tasks:**

1. Implement notification persistence and DTOs.
2. Implement list/filter/unread-count APIs.
3. Implement mark-one-read/unread, mark-all-read and delete operations.
4. Use Spring application/domain events so business services do not directly contain notification delivery logic.
5. Add notification event handlers for connection requests and accept/decline/remove workflows.
6. Add role-aware recipient filtering, especially for community-scoped notifications and alumni restrictions.
7. Add notification creation hooks for later phases: messages, alumni posts, projects, Q&A, community activity and hackathons.
8. Make notification writes transactional with the business operation where appropriate. Do not lose notifications silently if an event listener fails; define retry/logging behaviour before production.
9. Keep REST notification retrieval as the baseline. Realtime notification delivery is optional and is not required for the initial chat WebSocket implementation.

**APIs:**

```http
GET    /api/v1/notifications
PATCH  /api/v1/notifications/{id}/read
PATCH  /api/v1/notifications/read-all
DELETE /api/v1/notifications/{id}
```

**Completion criteria:** Notifications are persisted, filtered for the authenticated recipient, have correct unread counts and cannot be read/deleted by another user.

- [ ] Phase 5 complete

### Phase 6 — Projects, Alumni Posts, Campus Feed and Q&A

**Objective:** Implement the main content and collaboration modules.

Implement in the following subphases.

#### 6A. Projects and alumni support

**Entities:** `Project`, `ProjectLike`, `ProjectAlumniSupport`.

**Tasks:**
- Project create/list/detail/update/delete.
- Domain and text filtering; pagination and sorting.
- Owner-only update/delete.
- Project image, video and URL metadata.
- Unique per-user likes.
- Implement the alumni-facing **Join Project (Mentor / Guide / Fund)** action exactly as shown in the existing frontend.
- Use `ProjectSupportType` enum values `MENTORED_BY`, `GUIDED_BY`, `FUNDED_BY`. These are contribution tags, not user roles or authorization authorities.
- Only an authenticated `ALUMNI` user may join another user's project. The backend derives the alumnus identity from the Spring Security principal; do not accept the alumni ID or name from the request body.
- Joining is immediate. Do not implement a pending/approved/rejected status, owner approval workflow or `SupportStatus` enum.
- Use `UNIQUE(project_id, alumni_user_id)` so one alumnus has one current contribution type per project. Repeated join calls must not create duplicates; a changed `supportType` updates the existing row.
- An alumnus may contribute to multiple projects and a project may have multiple alumni contributors.
- An alumnus cannot join their own project. `STUDENT`, `COMMUNITY` and `COORDINATOR` cannot use this contribution endpoint.
- Leaving removes the authenticated alumnus's own contribution row only.
- Return the contributor's registered display name and contribution type in project list/detail DTOs so the frontend can render tags such as `Mentored by Ananya Sen`.
- Do not support external/unregistered alumni names in this flow. Do not include a manually supplied `alumniSupport` collection in project create/update DTOs.
- Notify the project owner when a new alumnus joins; do not send duplicate notifications for an idempotent repeat request.
- Notification events for project publication, likes and alumni contribution actions.

**APIs:**

```http
GET    /api/v1/projects
GET    /api/v1/projects/{id}
POST   /api/v1/projects
PUT    /api/v1/projects/{id}
DELETE /api/v1/projects/{id}
POST   /api/v1/projects/{id}/like
POST   /api/v1/projects/{id}/alumni-support
DELETE /api/v1/projects/{id}/alumni-support
```

Preserve the current frontend behaviour that allows alumni to publish projects unless the product owner changes this rule. The alumni contribution workflow is governed by Section 5.6 of this plan and overrides the older external-alumni/manual-attribution wording in `backend requirements.md`.

#### 6B. Alumni broadcast posts and campus feed

**Entities:** `AlumniPost`, `AlumniPostLike`, `AlumniPostComment`.

**Tasks:**
- Alumni-only post creation.
- Post listing, author filtering, tag filtering and pagination.
- Alumni post likes with one like per user.
- Add comments.
- Delete a comment only if the requester authored the comment or owns the post, per the requirements.
- Media and attachment support through the file storage abstraction.
- Opportunity/announcement notification events.
- Build a unified feed service that merges projects, alumni posts, questions and community updates into a normalized feed DTO.
- Preserve role-specific feed filtering; alumni must not receive community updates in their feed.

**APIs:**

```http
GET    /api/v1/feed
GET    /api/v1/alumni-posts
POST   /api/v1/alumni-posts
POST   /api/v1/alumni-posts/{postId}/like
POST   /api/v1/alumni-posts/{postId}/comments
DELETE /api/v1/alumni-posts/{postId}/comments/{commentId}
```

#### 6C. Campus Q&A

**Entities:** `Question`, `QuestionUpvote`, `QuestionAnswer`.

**Tasks:**
- List/search/filter questions with pagination.
- Student/coordinator question creation; alumni cannot ask questions.
- Unique per-user upvote toggle.
- Answer submission by permitted roles.
- Notifications to question authors and relevant alumni/users.

**APIs:**

```http
GET  /api/v1/questions
POST /api/v1/questions
POST /api/v1/questions/{id}/upvote
POST /api/v1/questions/{id}/answers
```

**Completion criteria:** Projects, posts, feed and Q&A work against PostgreSQL; role rules and ownership are tested; duplicate likes/upvotes are impossible at database level.

- [ ] Phase 6 complete

### Phase 7 — Campus Communities and Community Dashboard

**Objective:** Implement the public community directory and the complete community-owned management workspace.

**Entities:**

- `Community`
- `CommunityMember`
- `CommunityAnnouncement`
- `CommunityUpdate`
- `CommunityUpdateLike`
- `CommunityEvent`
- `CommunityEventRegistration`
- `CommunityTask`
- `CommunityDiscussion`
- `CommunityResource`
- `CommunityMeeting`
- `CommunityActivityLog`

**A. Public community features**

1. List/filter communities.
2. View community detail, organizers, updates and upcoming events.
3. Allow permitted roles to request to join or leave.
4. Store join requests as `PENDING_JOIN` until the community owner approves or declines.
5. Show correct member counts based on approved active membership only.
6. Allow permitted users to like community updates with one like per user.
7. Alumni must be blocked from community directory/join features as specified in the role matrix.

**B. Community dashboard**

Implement all dashboard capabilities represented in the frontend:

1. Overview KPIs and recent activity.
2. Analytics.
3. Member roster.
4. Join request approval/decline and role assignment.
5. Announcements with draft/scheduled/published states.
6. Events, registrations and attendance/check-in.
7. Tasks and status updates.
8. Discussions, feedback, replies and resolution status.
9. Resources and uploaded documents.
10. Meetings, agenda, minutes and decisions.
11. Activity logs for dashboard mutations.

(Overview and analytics may share a dashboard section in the existing UI; support both data requirements.)

**APIs:** Implement the public `/api/v1/communities/**` endpoints and the complete `/api/v1/community-dashboard/**` endpoint inventory in `backend requirements.md`, including members, join requests, announcements, events/registrations, tasks, discussions, resources, meetings, overview, analytics and activity logs.

**Critical security rule:** Every `/community-dashboard/**` operation must resolve the community using the authenticated Vistara user's internal ID and enforce `community.owner_user_id == currentUser.id`. Never trust a `communityId` sent by the client as proof of ownership. Community A must never access or mutate Community B's dashboard data.

**Business rules:**
- Each dashboard mutation must append a `CommunityActivityLog` entry within the same transaction.
- Approving a join request changes membership to `ACTIVE`, sets `joined_at`, updates member count and logs the action atomically.
- Declining a request changes its status and logs the action.
- Published announcements should create the corresponding public `CommunityUpdate` and relevant notification events.
- Dashboard-created events must automatically appear in the public community detail page.
- Calculate analytics from persisted records, not hardcoded seed values.
- Do not build community update comments unless the frontend feature is explicitly approved.

**Completion criteria:** Public community features and all dashboard sections use persistent data; community ownership is tested against cross-community access; event/announcement/member counts remain consistent.

- [ ] Phase 7 complete

### Phase 8 — Hackathons and Team Applications

**Objective:** Implement hackathon discovery and coordinator review workflows.

**Entities:** `Hackathon`, `HackathonApplication`.

**Tasks:**
1. List and view hackathons.
2. Coordinator-only create/update/delete of official hackathons.
3. Student-only team application creation and deletion by owner.
4. Validate member count is between 2 and 4 and enforce all other request validations from `backend requirements.md`.
5. Implement `PUBLIC`, `CONNECTIONS` and `DEPARTMENT` visibility server-side.
6. Owners and coordinators have the visibility described in the requirements; other users see only records permitted by the visibility rules.
7. Only coordinators can accept/reject applications.
8. Store reviewer, review status and review timestamp.
9. Generate the required notifications without sending hackathon notifications to alumni.
10. Keep the unused `HackathonTeamMatcher` out of scope unless separately approved and integrated in the frontend.

**APIs:**

```http
GET    /api/v1/hackathons
GET    /api/v1/hackathons/{id}
POST   /api/v1/hackathons
PUT    /api/v1/hackathons/{id}
DELETE /api/v1/hackathons/{id}
GET    /api/v1/hackathon-applications
POST   /api/v1/hackathon-applications
PATCH  /api/v1/hackathon-applications/{id}/status
DELETE /api/v1/hackathon-applications/{id}
```

**Completion criteria:** Coordinator review permissions and all visibility modes are tested; a student cannot review another team's application or delete someone else's application.

- [ ] Phase 8 complete

### Phase 9 — Direct Messaging with Supabase Realtime

**Objective:** Build persistent one-to-one messaging with real-time delivery through Supabase Realtime WebSocket channels.

**Entity:** `DirectMessage`, retaining the one-to-one thread behaviour, canonical thread key, sender/recipient references and per-user history-clearing semantics in `backend requirements.md`.

**Architecture decision:**

- Spring Boot is the trusted message-write API.
- Spring Boot validates the sender from the authenticated Vistara principal; it must not trust a supplied sender ID.
- Spring Boot validates the recipient and saves the message to Supabase PostgreSQL through JPA.
- A PostgreSQL trigger emits a Supabase Realtime **private Broadcast** event after a message is inserted.
- The frontend subscribes using the Supabase client and the signed-in user's Supabase Auth session.
- Use a private per-user topic, for example `user:<supabase-auth-user-uuid>`, so a user only subscribes to their own incoming-message stream.
- The trigger/event payload should contain only the fields required by the chat UI. Do not expose internal/private columns unnecessarily.
- Use RLS policies on `realtime.messages` to allow only the matching authenticated Supabase user to receive events on their own private topic. The policy must map `auth.uid()` to `public.users.auth_user_id` safely.
- Disable public channel access for the chat channels and require private-channel authorization.
- Do not let clients publish authoritative `new_message` events. Message creation must go through Spring Boot, so a client cannot forge another sender or create an event without a persisted row.
- Use Supabase Realtime for delivery, not for message persistence. Reload conversation history through the Spring Boot API.

Supabase's current Realtime guidance recommends Broadcast for scalability/security; Postgres Changes is simpler but does not scale as well. Use private Broadcast for the planned implementation. A Postgres Changes proof of concept is acceptable only if explicitly chosen and protected by correct RLS; do not combine both methods without a reason.

**Tasks:**

1. Implement contact listing and role/search filters.
2. Implement thread history retrieval.
3. Implement send-message REST API with authenticated sender resolution.
4. Implement message delete by sender only.
5. Implement clear-thread behaviour that hides messages for the current user without deleting the other participant's history.
6. Add notification event when a message is sent.
7. Add the database trigger/function that emits the private Broadcast event after the message insert commits.
8. Add RLS policies for private channel receive authorization, with a safe mapping from Supabase `auth.uid()` to Vistara users.
9. Ensure private channel topics do not allow a user to subscribe to another user's messages.
10. Integrate Supabase Realtime subscription/unsubscription in the existing `MessagesPage.jsx` without redesigning it.
11. Deduplicate messages in the UI by message ID because the API response and Realtime event may arrive close together.
12. On reconnect, reload the thread from the REST API to recover any missed Realtime events.
13. Implement online presence and typing indicators only if the existing frontend supports them or the user explicitly requests them. They are not prerequisites for persisted one-to-one chat.

**APIs:**

```http
GET    /api/v1/messages/contacts
GET    /api/v1/messages/threads/{peerId}
POST   /api/v1/messages
DELETE /api/v1/messages/{messageId}
DELETE /api/v1/messages/threads/{peerId}
```

**Completion criteria:**
- Message is saved in PostgreSQL before being delivered.
- Recipient receives the new-message event without refreshing the page.
- Only conversation participants can retrieve message history through Spring Boot.
- Only the intended authenticated user can subscribe to their private incoming-message channel.
- Client cannot forge sender identity or publish authoritative message events.
- Clearing one user's thread does not clear the other user's history.
- Reconnection restores missed messages from the database.

- [ ] Phase 9 complete

### Phase 10 — Global Search, Complete Frontend Integration, Testing and Deployment

**Objective:** Complete the integration between the existing frontend and all backend modules, then prepare a secure deployment.

**A. Global search**

Implement `GET /api/v1/search?q=...` across the relevant alumni, student, project, question, community and hackathon records, respecting role restrictions and visibility. Preserve the frontend's expected search result DTO and result limit.

**B. Frontend API integration**

1. Add/complete the frontend Supabase client configuration using only the project URL and publishable/anon key in the browser.
2. Replace the mocked login/register behaviour with Supabase Auth calls.
3. After authenticated onboarding, call the Spring Boot provisioning endpoint.
4. Attach the current Supabase access token to every protected REST request.
5. Handle Supabase token refresh using the Supabase client; do not build a separate frontend custom refresh-token system.
6. Hydrate the frontend current-user context from `GET /api/v1/auth/me`.
7. Replace local-storage/mock data operations in `AppDataContext`, `useCommunityDashboard`, `useDetailFetch` and related modules with API calls.
8. Replace `FileReader.readAsDataURL` persistence with multipart upload and returned file URLs.
9. Integrate Supabase Realtime only for the Phase 9 chat event stream.
10. Preserve existing route guards as UX conveniences but rely on Spring Security and server-side authorization for actual protection.
11. Keep only non-sensitive UI preferences in local storage; the database is the source of truth for platform data.

Use the component-to-endpoint mapping in `backend requirements.md` as the integration checklist.

**C. Testing**

- Unit tests for services, validators, role mapping, visibility rules, counters and notification generation.
- Spring Security tests for all four roles and `401`/`403` behaviour.
- Integration tests against PostgreSQL, preferably using Testcontainers for repeatable CI tests; run a separate smoke test against the actual Supabase development project.
- Test Supabase JWT verification with valid, expired, invalid-signature, wrong-issuer, unknown-mapping and inactive-user cases.
- Test ownership boundaries: profile, project, comment, message, hackathon application and community dashboard.
- Test duplicate likes/upvotes/connections and transaction rollback cases.
- Test visibility: public, connected users, department-specific and coordinator override.
- Test Realtime private channel authorization with two different Supabase test users; verify user A cannot receive user B's private chat events.
- Test reconnect and REST history recovery.
- Verify OpenAPI/Swagger endpoint definitions.

**D. Production readiness**

- Add Dockerfile and deployment configuration appropriate to the chosen hosting provider.
- Configure production environment variables and secret injection.
- Configure CORS for the deployed frontend domain only.
- Use HTTPS.
- Set safe database connection-pool limits.
- Ensure Flyway migration is controlled and repeatable.
- Configure database backup/restore expectations and monitoring.
- Add structured logs without passwords, tokens or private message bodies.
- Configure health checks and error monitoring.
- Review Supabase RLS and Realtime private-channel policies before release.

**Completion criteria:** All existing frontend modules use the backend; automated tests pass; the production deployment uses environment secrets; users cannot access another user's or community's data; real-time chat works and recovers missed messages.

- [ ] Phase 10 complete

---

## 7. API Contract and Frontend Mapping Rules

Use `/api/v1` as the base path. Preserve the endpoint paths and request/response contracts defined in `backend requirements.md`. The following is the implementation checklist by domain:

| Domain | Required API groups |
|---|---|
| Auth/provisioning | `POST /auth/provision`, `GET /auth/me`; Supabase handles sign-up/sign-in/refresh/sign-out |
| Metadata | `GET /meta/branches` |
| Profiles | `GET/PUT /users/me/profile`, `PATCH /users/me/professional-links`, student resume and teammate-status endpoints |
| Directories | `/students`, `/students/{id}`, `/alumni`, `/alumni/{id}` |
| Connections | `/connections`, `/connections/requests/{targetUserId}`, accept and delete endpoints |
| Feed/posts | `/feed`, `/alumni-posts`, likes and comments |
| Projects | `/projects`, likes and alumni-support endpoints; contribution requests contain `supportType` only and derive the alumnus from the authenticated principal |
| Q&A | `/questions`, upvote and answer endpoints |
| Communities | `/communities`, join/leave and community update likes |
| Community dashboard | `/community-dashboard/**` endpoints for all dashboard capabilities |
| Hackathons | `/hackathons`, `/hackathon-applications` and review endpoints |
| Messaging | `/messages/contacts`, thread retrieval, send, delete and clear-thread endpoints |
| Notifications | `/notifications`, read, read-all and delete endpoints |
| Search | `/search?q=...` |
| Files | `/files/upload` and student resume upload |

For exact DTO fields, validation rules, status codes and all dashboard endpoints, consult the corresponding detailed sections in `backend requirements.md`. Do not create a second incompatible API contract. **Exception/clarification for project alumni contributions:** this plan's Section 5.6 is authoritative and supersedes the original `roleType` / optional `alumniSupport` payload and nullable external-alumni fields in `backend requirements.md`. Project create/update payloads must not create contributions; use the dedicated `/projects/{projectId}/alumni-support` endpoint with `{ "supportType": "MENTORED_BY" }`.

### 7.1 Standard API behaviour

- Use correct HTTP status codes (`200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `413`, `500`).
- Use a consistent error response with `timestamp`, `status`, `error`, `message`, `path` and optional `fieldErrors`.
- Validate all request DTOs with `@Valid`.
- Use pagination for directories, feeds, projects and Q&A.
- Do not accept owner/actor IDs from the client when they can be derived from the authenticated principal.
- Document all protected endpoints and required roles in Swagger.

---

## 8. Cross-Cutting Business Rules

These rules must be applied consistently across all phases.

### 8.1 Ownership

- A user may update/delete only records they own, except explicitly documented moderator/coordinator permissions.
- A comment may be deleted by its author or the owner of its parent alumni post as specified.
- A student may delete only their own hackathon application.
- A direct message may be deleted only by its sender; clearing a thread is per-user, not global.
- A community account may manage only the community owned by its authenticated Vistara user.

### 8.2 Visibility

Apply visibility on the backend before serializing results:

- `PUBLIC`: visible to permitted roles.
- `CONNECTIONS`: visible to the owner, permitted coordinator and connected users according to the specific feature's rules.
- `DEPARTMENT`: visible when the current user's department matches one of the target branches, plus explicitly permitted owner/coordinator access.

Use current connection records to make connection-based decisions. Do not trust client-supplied `isConnected` flags.

### 8.3 Notifications

Notifications must be generated for the events listed in `backend requirements.md`. Resolve recipients on the backend. Apply role-based filtering. Avoid notifying the actor about their own action unless explicitly required.

### 8.4 Counters and uniqueness

Likes, upvotes, member counts, registration counts and other denormalized counters must be transaction-safe and consistent with their underlying rows. Use database uniqueness constraints for per-user reactions and memberships.

### 8.5 Project alumni contributions

- Contribution types are business classifications, not user roles or Spring Security authorities.
- Only authenticated `ALUMNI` users may create/change/delete their own project contribution.
- The contribution is immediately visible after the join operation succeeds; no approval state is used.
- Resolve contributor identity and display name from the authenticated Vistara user record.
- Enforce one contribution row per `(project_id, alumni_user_id)` at the database level.

### 8.6 Time and dates

- Store timestamps with timezone (`TIMESTAMPTZ`).
- Return ISO-8601 date/time values.
- Use `Asia/Kolkata` for the teammate deadline auto-expiry rule because the platform's university context is India.

---

## 9. Final Frontend Integration Checklist

Use this checklist during Phase 10. Do not mark an item complete until tested against the running backend.

- [ ] Supabase Auth registration works for allowed self-service roles.
- [ ] Supabase email confirmation works if enabled.
- [ ] Vistara account provisioning creates the correct profile record.
- [ ] Coordinator account provisioning is not publicly available.
- [ ] Login returns a Supabase session and the frontend retrieves Vistara profile data.
- [ ] Protected REST calls include the current Supabase access token.
- [ ] Spring Security loads the Vistara role from PostgreSQL.
- [ ] Profile pages read/write backend data.
- [ ] Student/alumni directories read backend data and apply server-side filters.
- [ ] Connection actions persist and update the UI.
- [ ] Feed, alumni posts, comments and likes persist.
- [ ] Projects, project likes and alumni support persist.
- [ ] Q&A and upvotes/answers persist.
- [ ] Community directory and community dashboard persist.
- [ ] Hackathon applications and coordinator decisions persist.
- [ ] Notifications persist and filter correctly.
- [ ] Messages persist and arrive through Supabase Realtime.
- [ ] Chat history reloads after reconnect.
- [ ] Uploads return stable file URLs and enforce size/type limits.
- [ ] Global search uses backend results.
- [ ] Existing frontend routes and role-based UI restrictions continue to behave as expected.

---

## 10. Known Gaps and Decisions to Record

The following issues were found during the frontend audit. Keep them visible in the implementation notes; do not silently invent a solution.

1. **Student USN registration field:** Add the field or define an approved onboarding step before student registration is enabled in production.
2. **Coordinator authentication UI:** Backend role exists in requirements, but current frontend registration/login UI omits it. Coordinator accounts must be provisioned securely. Decide whether a coordinator login selector is needed in the frontend.
3. **Guest profile creation modals:** The frontend's add-profile controls appear unreachable behind protected routes. Do not build public profile creation endpoints solely for these controls.
4. **Community join semantics:** This plan chooses pending approval (`PENDING_JOIN`) until the community owner approves. Ensure frontend labels/status reflect this during integration.
5. **Community update comments:** No implemented comment UI exists. Do not add the table/API until the feature is approved.
6. **Community event source:** Use one `CommunityEvent` dataset for dashboard and public listings.
7. **Like/upvote consistency:** Backend must prevent duplicate likes/upvotes, even where mock frontend state currently permits them.
8. **Alumni project creation:** Preserve current frontend behaviour unless a product decision changes it.
9. **Project alumni contributions (resolved):** Use `ProjectAlumniSupport` with `ProjectSupportType` (`MENTORED_BY`, `GUIDED_BY`, `FUNDED_BY`). A registered alumnus joins directly; no approval status/workflow; one contribution type per alumnus per project; changing type updates the same row; leave deletes the caller's row. External/unregistered alumni attribution and manually assigning contributors during project create/update are not supported. This decision overrides the older wording in `backend requirements.md`.
10. **University email verification:** Confirm whether a domain allowlist, roster verification or graduation verification is required. Do not hardcode `@vistara.edu.in` as a production requirement without approval.
11. **HackathonTeamMatcher:** Unused in the current frontend; do not implement invites/team-matcher APIs until it is wired into the product.
12. **File storage provider:** Decide between Supabase Storage and another object store before production deployment. Keep the application-facing storage interface provider-neutral.
13. **Realtime message channel policy:** Verify private Broadcast authorization with real Supabase test users before production. Never make chat topics public as a shortcut.

---

## 11. Phase Execution Report Template

At the end of each requested phase, the coding agent must provide a report in this format:

```text
Phase: <number and name>
Status: COMPLETE / PARTIALLY COMPLETE / BLOCKED

Implemented:
- ...

Files created/modified:
- ...

Database migrations:
- ...

APIs implemented:
- ...

Security and role rules verified:
- ...

Tests executed:
- Command:
- Result:

Manual verification:
- ...

Configuration still required:
- ...

Known issues / blockers:
- ...

Next phase:
- ...
```

Do not report a phase as complete if it only compiles. Its phase-specific acceptance criteria and relevant tests must pass.

---

## 12. Official Technical References

Use official documentation when configuring Supabase or Spring Security. Confirm the current instructions at implementation time.

- Supabase Auth JWTs: https://supabase.com/docs/guides/auth/jwts
- Supabase JWT signing keys and JWKS: https://supabase.com/docs/guides/auth/signing-keys
- Supabase database connection methods: https://supabase.com/docs/guides/database/connecting-to-postgres
- Supabase connection pooling and limits: https://supabase.com/docs/guides/database/connecting-to-postgres/pooling-and-limits
- Supabase Realtime Broadcast and Postgres Changes: https://supabase.com/docs/guides/realtime/subscribing-to-database-changes
- Supabase Realtime authorization/private channels: https://supabase.com/docs/guides/realtime/authorization
- Spring Security OAuth2 Resource Server JWT: https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html

---

## 13. Current Project Status

Update this section as phases are completed. Do not pre-check future work.

| Phase | Name | Status |
|---|---|---|
| 0 | Requirement finalization and repository audit | Not started |
| 1 | Spring Boot foundation and Supabase PostgreSQL connectivity | Not started |
| 2 | Supabase Auth integration and Spring Security authorization | Not started |
| 3 | Profiles, professional links and file storage | Not started |
| 4 | Student/alumni directories and connections | Not started |
| 5 | Notification infrastructure | Not started |
| 6 | Projects, alumni posts, campus feed and Q&A | Not started |
| 7 | Communities and community dashboard | Not started |
| 8 | Hackathons and team applications | Not started |
| 9 | Direct messaging with Supabase Realtime | Not started |
| 10 | Global search, frontend integration, testing and deployment | Not started |

**Start instruction:** Begin with Phase 0 only. After Phase 0 is reviewed, wait for the user to explicitly request Phase 1. Continue in the same way for every subsequent phase.
