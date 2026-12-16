# Vistara Backend

Campus networking and collaboration API built with **Java 17**, **Spring Boot 3.4.7**, **Maven**, **Spring Security (OAuth2 Resource Server)**, **Spring Data JPA / Hibernate**, **Flyway**, and **Supabase PostgreSQL / Realtime**.

## Prerequisites

- **Java 17+** (`java -version`)
- **Maven Wrapper** included (`.\mvnw.cmd` on Windows, `./mvnw` on Linux/macOS)
- **PostgreSQL 17 / Supabase project** (PostgreSQL connection + Supabase Auth + Supabase Realtime)

## Architecture & Modules

The backend (`com.vistara`) is organized into domain modules with controller -> service -> repository -> entity/DTO layering:

| Module | Responsibility |
| --- | --- |
| `auth` | Student and Alumni self-registration (`/api/v1/auth/register/student`, `/api/v1/auth/register/alumni`) |
| `user` | Current user session & profile lookup (`/api/v1/users`) |
| `profile` | Student & Alumni profiles, verification state, certificates, and experiences (`/api/v1/profiles`) |
| `connection` | Peer connection requests, acceptance, decline/removal (`/api/v1/connections`) |
| `messaging` | One-to-one direct messaging, pagination, read receipts (`/api/v1/conversations`) |
| `community` | Community requests, discovery, memberships, and community management dashboard (`/api/v1/communities`, `/api/v1/community`, `/api/v1/community-requests`) |
| `feed` | Campus feed posts, likes, comments, pins, and official announcements (`/api/v1/posts`) |
| `project` | Student projects, likes, and alumni support (`/api/v1/projects`) |
| `question` | Q&A discussions, answers, and upvotes (`/api/v1/questions`) |
| `hackathon` | Hackathons, team applications, team-finder posts, and join requests (`/api/v1/hackathons`) |
| `notification` | In-app notifications and unread counts (`/api/v1/notifications`) |
| `admin` | Admin user management, student/alumni verification, community request approvals, and audit logs (`/api/v1/admin/**`) |
| `meta` | Campus academic branch metadata (`/api/v1/meta`) |
| `security` | Stateless Supabase JWT validation, PostgreSQL role resolution, and 401/403 handlers |
| `config` | CORS, OpenAPI/Swagger, request correlation filter, and Phase 12 test-target isolation |
| `common` | Global exception handling (`GlobalExceptionHandler`) and `/api/v1/health` |
| `supabase` | Supabase Admin/Auth client integration |

## Authentication, `app_users` Mapping & Authorization

1. **Supabase Auth & JWT Validation:** Clients authenticate with Supabase Auth and send `Authorization: Bearer <access_token>`. `SecurityConfig` configures Spring Security as a stateless OAuth2 Resource Server validating ES256 JWTs against `SUPABASE_JWT_ISSUER_URI`, `SUPABASE_JWKS_URI`, and `SUPABASE_JWT_AUDIENCE`.
2. **UUID -> `app_users` Mapping:** `SupabaseJwtAuthenticationConverter` extracts the JWT `sub` UUID (`supabase_user_id`) and loads the corresponding `app_users` record from PostgreSQL. Unregistered Supabase users receive `ROLE_UNREGISTERED` (permitted only to call `/api/v1/auth/register/student` or `/api/v1/auth/register/alumni`).
3. **Role-Based Authorization:** Authoritative roles (`STUDENT`, `ALUMNI`, `COMMUNITY`, `ADMIN`) and account status (`account_status`, `deleted_at`) come from PostgreSQL `app_users`—client-editable JWT role claims are ignored. Inactive/deleted accounts are rejected. Method-level `@PreAuthorize` and URL rules enforce role access (e.g., `/api/v1/admin/**` requires `ADMIN`, `/api/v1/conversations/**` requires `STUDENT` or `ALUMNI`).

## Environment Configuration

Copy `backend/.env.example` to `backend/.env` (never commit real credentials to Git):

```powershell
Copy-Item backend\.env.example backend\.env
```

### Environment Variables (`application.yml`, `application-dev.yml`, `application-prod.yml`, `application-phase12-test.yml`)

| Variable | Description | Default / Notes |
| --- | --- | --- |
| `SPRING_PROFILES_ACTIVE` | Active Spring profile (`dev`, `prod`, or `phase12-test`) | `dev` |
| `SERVER_PORT` | HTTP server port | `8080` |
| `SPRING_DATASOURCE_URL` | PostgreSQL JDBC URL (Session Pooler port `5432` recommended for Flyway) | `jdbc:postgresql://localhost:5432/postgres` in `dev` |
| `SPRING_DATASOURCE_USERNAME` | PostgreSQL username (`postgres.<project-ref>` on Supabase pooler) | `postgres` in `dev` |
| `SPRING_DATASOURCE_PASSWORD` | PostgreSQL password | `postgres` in `dev` |
| `DB_POOL_MAX_SIZE` | HikariCP `maximum-pool-size` | `10` |
| `DB_POOL_MIN_IDLE` | HikariCP `minimum-idle` | `2` |
| `VISTARA_CORS_ALLOWED_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `SUPABASE_URL` | Supabase project HTTPS URL | Required for Supabase Auth integration |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key (backend-only; never expose to frontend) | Empty by default |
| `SUPABASE_JWT_ISSUER_URI` | Supabase Auth issuer URI (`https://<ref>.supabase.co/auth/v1`) | Empty by default |
| `SUPABASE_JWKS_URI` | Supabase JWKS endpoint (`https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`) | Empty by default |
| `SUPABASE_JWT_AUDIENCE` | Expected JWT `aud` claim | `authenticated` |
| `VISTARA_ADMIN_BOOTSTRAP_ENABLED` | Enables one-time initial admin provisioning on startup | `false` |
| `VISTARA_ADMIN_BOOTSTRAP_EMAIL` | Initial admin email (when bootstrap enabled) | Empty |
| `VISTARA_ADMIN_BOOTSTRAP_PASSWORD` | Initial admin password (when bootstrap enabled) | Empty |
| `VISTARA_ADMIN_BOOTSTRAP_FULL_NAME` | Initial admin display name | `Vistara Administrator` |
| `SWAGGER_UI_ENABLED` | Enables Swagger UI in `prod` profile | `false` in `prod` |
| `OPENAPI_DOCS_ENABLED` | Enables `/v3/api-docs` in `prod` profile | `false` in `prod` |
| `VISTARA_DEV_REMOTE_DATABASE_CONFIRMED` | Explicit opt-in required when `dev` uses a non-loopback datasource | Unset/`false` |
| `VISTARA_PHASE12_POSTGRES_TESTS` | Enables live PostgreSQL RLS integration test (`Phase12PostgresRlsIntegrationTest`) | `false` |
| `VISTARA_TEST_ENVIRONMENT_CONFIRMED` | Required `true` by `phase12-test` target validator | `false` |
| `VISTARA_TEST_SUPABASE_PROJECT_REF` | 20-char test Supabase project reference (`phase12-test` only) | Empty |
| `VISTARA_PRODUCTION_SUPABASE_PROJECT_REF` | 20-char production reference verified distinct from test (`phase12-test` only) | Empty |

> **Note on `backend/.env.example`:** It also includes `SUPABASE_ANON_KEY` for convenience when running client/integration scripts; the Spring Boot application itself uses `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_JWT_*`.

## Profiles

- **`dev` (`application-dev.yml`):** Defaults datasource to loopback `localhost:5432/postgres` if unset, enables `DEBUG` logging for `com.vistara`, and exposes detailed `/actuator/health` and Swagger UI (`/swagger-ui.html`, `/v3/api-docs`). Using a remote datasource under `dev` requires `VISTARA_DEV_REMOTE_DATABASE_CONFIRMED=true`.
- **`prod` (`application-prod.yml`):** Sets `spring.jpa.show-sql: false`, `management.endpoint.health.show-details: never`, `SWAGGER_UI_ENABLED=false`, and `OPENAPI_DOCS_ENABLED=false` by default.
- **`phase12-test` (`application-phase12-test.yml`):** Isolated test profile guarded by `Phase12TestTargetValidator` and `Phase12TestIsolationInitializer`, disabling admin bootstrap and enforcing strict test/production project separation.

## Database & Flyway Migrations (V1–V12)

Hibernate is configured with `ddl-auto: validate`, and Flyway runs automatically on startup (`locations: classpath:db/migration`, `baseline-on-migrate: false`, `validate-on-migrate: true`):

- `V1__init_branches.sql` — Campus academic branches seed
- `V2__users_and_profiles.sql` — `app_users`, `student_profiles`, `alumni_profiles`, certificates, experiences
- `V3__admin_audit_logs.sql` — `audit_logs`
- `V4__community_requests_and_notifications.sql` — `community_requests`, `notifications`
- `V5__community_memberships_and_dashboard.sql` — `communities`, memberships, discussions, events, resources, tasks, meetings, activity logs
- `V6__feed_and_announcements.sql` — `posts`, audiences, branch targets, attachments, likes, comments, pins
- `V7__connections_and_discovery_indexes.sql` — `user_connections` and profile GIN/directory indexes
- `V8__projects_and_collaboration.sql` — `projects`, likes, `project_alumni_supports`
- `V9__questions_and_discussions.sql` — `questions`, `question_answers`, `question_upvotes`
- `V10__hackathons_and_team_applications.sql` — `hackathons`, `hackathon_applications`
- `V11__hackathon_team_posts_and_join_requests.sql` — `hackathon_team_posts`, `hackathon_join_requests`
- `V12__direct_messaging.sql` — `conversations`, `conversation_participants`, `messages`, RLS policies, and Realtime broadcast triggers/policies

## Running the Backend

Load `backend/.env` into the process environment (PowerShell example):

```powershell
Push-Location backend
Get-Content .env | ForEach-Object {
  if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$') {
    [System.Environment]::SetEnvironmentVariable($Matches[1], $Matches[2].Trim().Trim('"').Trim("'"), 'Process')
  }
}
.\mvnw.cmd spring-boot:run
Pop-Location
```

Default endpoints (when enabled in `dev`):
- Health: `GET http://localhost:8080/api/v1/health` and `GET http://localhost:8080/actuator/health`
- Swagger UI: `http://localhost:8080/swagger-ui.html`
- OpenAPI JSON: `http://localhost:8080/v3/api-docs`

## Running Tests

### Offline Unit & WebMvc Tests (No Database Credentials Required)

```powershell
cd backend
.\mvnw.cmd clean test
```

*(Note: Live-DB integration tests annotated with `@EnabledIfEnvironmentVariable` are skipped automatically when `SPRING_DATASOURCE_URL` / `VISTARA_PHASE12_POSTGRES_TESTS` are unset.)*

Focused Phase 12 messaging unit/WebMvc tests:

```powershell
.\mvnw.cmd "-Dtest=ConversationServiceTest,ConversationControllerWebMvcTest" test
node --test ..\tests\messagingService.test.mjs ..\tests\messagingRealtime.test.mjs
```

### Phase 12 Isolated Test Profile & PostgreSQL RLS Tests

`backend/.env.test` is not loaded automatically by Spring Boot. Use `backend/run-phase12-test.ps1` in an interactive PowerShell terminal:

```powershell
cd backend
.\run-phase12-test.ps1                              # Local preflight only (no DB connection)
.\run-phase12-test.ps1 -Start                       # Preflight + start against disposable test DB
.\run-phase12-test.ps1 -RunPostgresIntegrationTests # Preflight + Phase12PostgresRlsIntegrationTest
```

Offline contract tests for the launcher:

```powershell
node --test ..\tests\phase12Launcher.test.mjs
```

Never point `run-phase12-test.ps1` or `Phase12PostgresRlsIntegrationTest` at a production database.

## Phase 12 Direct Messaging & Supabase Realtime

`V12__direct_messaging.sql` creates one-to-one `conversations`, `conversation_participants`, and `messages` with participant-scoped PostgreSQL RLS (`SELECT`-only grants for `authenticated`; no direct client write grants). Spring Boot enforces an active `CONNECTED` relationship in `user_connections` before creating a conversation or sending messages; removing a connection preserves read history (`canSend: false`) while blocking new sends until reconnected.

- `GET /api/v1/conversations`
- `POST /api/v1/conversations` (`{ "targetUserId": "<app-user-uuid>" }`)
- `GET /api/v1/conversations/{conversationId}/messages?page=0&size=50`
- `POST /api/v1/conversations/{conversationId}/messages` (`{ "text": "..." }`)
- `PATCH /api/v1/conversations/{conversationId}/read`

The frontend subscribes to private Supabase Broadcast channels `conversation:<conversation-uuid>` and `user:<app-user-uuid>`. Database triggers emit conversation broadcasts (`INSERT` on `messages`, `UPDATE` of `last_read_at` on `conversation_participants`) and inbox `conversation_created` events only after Spring Boot writes to PostgreSQL. `realtime.messages` RLS policies restrict subscriptions to verified participants/owners and block direct client-side broadcast publishing (`conversation_broadcast_client_send_block`). In Supabase project settings, disable **Allow public access** for Realtime channels so private-channel authorization cannot be bypassed.
