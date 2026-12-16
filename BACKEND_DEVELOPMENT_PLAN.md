# Vistara -- Complete Backend Development Plan

**Purpose:** A phased development roadmap for building the Vistara
backend from project setup through frontend integration, testing, and
deployment.

This plan incorporates the requirements and decisions confirmed so far.
It is intended to be followed phase by phase; do not generate the entire
backend in one step. Complete, test, and review each phase before moving
to the next.

------------------------------------------------------------------------

## 1. Confirmed architecture and technology stack

### Architecture

-   **Frontend:** React + Vite.
-   **Identity and authentication:** Supabase Auth.
-   **JWT issuance:** Supabase Auth issues the access token.
-   **Backend:** Java 17 + Spring Boot 3 + Maven.
-   **API security:** Spring Security validates Supabase JWTs on
    protected requests.
-   **Database:** Supabase PostgreSQL is the primary application
    database.
-   **Live chat:** Supabase Realtime, authenticated with the user's
    Supabase access token.
-   **File storage:** Supabase Storage where required for profile
    pictures, post attachments, project images, and similar assets.
-   **API documentation:** Swagger / OpenAPI.
-   **Database migrations:** Flyway.
-   **Testing:** JUnit 5, Mockito, and Spring Boot Test.

### Authentication responsibility split

1.  Supabase Auth handles registration, login, password management, and
    JWT generation.
2.  The React frontend sends the Supabase access token as a Bearer token
    to Spring Boot.
3.  Spring Security validates the JWT signature and claims, including
    issuer and expiration.
4.  Spring Boot identifies the Supabase user through the token subject
    (`sub`).
5.  Spring Boot loads the Vistara application account and role from
    PostgreSQL.
6.  Spring Security enforces Vistara's role and resource-level
    permissions.
7.  The same Supabase access token is used to authenticate the user's
    Supabase Realtime connection.

**Do not implement a second, application-generated JWT.** Spring
Security is the token validator and authorization layer, not the token
issuer.

Use the Supabase project's actual JWT signing configuration. Prefer
public-key/JWKS verification when supported by the project's signing
algorithm. Confirm the issuer, audience requirements, signing algorithm,
and key-rotation behavior before configuring the resource server.

### Four application roles only

-   `STUDENT`
-   `ALUMNI`
-   `COMMUNITY`
-   `ADMIN`

There is no `COORDINATOR` role. Remove legacy Coordinator references
from the backend design and, during frontend integration, audit any
remaining legacy references.

### Public registration rules

-   Public registration is available only for Student and Alumni.
-   There is no public Community registration.
-   There is no public Admin registration.
-   Community identities are provisioned through the approved Community
    request workflow.
-   Admin identities are provisioned through a controlled process.

### Important account distinction

A person may have a personal Student account and a separate Community
account. These are separate Supabase Auth identities and separate
Vistara application accounts. The Student account is not converted into
a Community account.

------------------------------------------------------------------------

## 2. Product requirements that the backend must preserve

### Student and Alumni

-   Student and Alumni use the common login experience.
-   Registration offers only Student or Alumni.
-   Student profiles contain the relevant academic and personal
    information, skills, projects, achievements, and other fields
    represented in the frontend.
-   Alumni profiles contain professional information such as company,
    designation, expertise, and other frontend-supported fields.
-   Students cannot publish ordinary Home Feed posts.
-   Alumni can publish posts according to the agreed feed rules.
-   Students can explore projects, questions, communities, and
    hackathons, and use the relevant collaboration/application
    workflows.
-   Student verification is a separate status from account status and
    does not determine whether the user can log in.

### Community request and Community account lifecycle

1.  A logged-in Student submits a Community request from the Communities
    section.
2.  The backend identifies the requester from the authenticated Supabase
    JWT. The Student should not have to re-enter details already
    available in their Student account.
3.  The Student supplies the Community-specific details and a separate
    Community email and password.
4.  The request is reviewed by an Admin.
5.  If approved:
    -   The Community account becomes active.
    -   The requesting Student becomes the default Community Head.
    -   The Student receives an approval notification.
    -   The Community Head can log in to the separate Community account
        using the Community email and password submitted with the
        request.
6.  If rejected:
    -   The Student receives a rejection notification containing the
        Admin's reason.
    -   The rejection reason and review information are recorded.
    -   The Community account must not be allowed to access Vistara
        while rejected.
7.  The Community account and the Student account remain separate.

**Credential handling:** Supabase Auth should own and securely hash
Community credentials. Do not store plaintext passwords or duplicate
password hashes in Vistara application tables or request records. The
implementation must securely support the agreed behavior of using the
same Community credentials after approval. Decide and test the exact
pending-identity provisioning/activation approach against Supabase
Auth's supported Admin APIs before implementing it.

### Community membership lifecycle

-   A Student applies to join a Community.
-   This is not a paid membership, subscription, or pricing workflow.
-   The application is routed to the relevant Community Head through the
    Community account.
-   The Community Head can review, approve, or reject the application
    after logging in as the Community account.
-   The backend records the application status and decision.
-   Membership access is granted only after approval.
-   The requester and the Community being joined must be recorded
    distinctly.

### Admin features

The agreed Admin capabilities include:

-   User management.
-   Student verification.
-   Community request review and approval/rejection.
-   Announcements and Home Feed management.
-   Audience targeting for Students, Alumni, or both.
-   Branch-based audience targeting, including all branches or selected
    branches.
-   Pinning and unpinning posts created by other users while preserving
    the original author.
-   Relevant moderation and administrative controls.

The latest Admin frontend changes have not yet been pushed to the
inspected repository. Treat these agreed requirements as the
specification, then reconcile them against the latest source when
available.

**Do not confuse removing Admin Dashboard navigation modules for
Communities and Hackathons with deleting the underlying student-facing
Community or Hackathon functionality.** Community Requests remain in the
Admin area. Student-facing Community and Hackathon features remain in
scope.

### Feed and announcements

-   Announcements should use the same post/feed presentation model as
    the Home Feed.
-   Admin can create official posts/announcements.
-   Admin can target Students, Alumni, or both, and can target all
    branches or selected branches.
-   Admin can pin or unpin another user's post.
-   Pinning must not change the original author.
-   Keep the distinction between an official Admin post and an
    Alumni/Community-authored post.
-   Do not create a disconnected announcements system if the agreed
    behavior is a shared feed model.

### Other feature areas identified in the frontend

The inspected frontend includes or has included:

-   Student and Alumni profiles and directories.
-   Home Feed.
-   Communities discovery and detail.
-   Community dashboard and its operational features.
-   Projects.
-   Questions.
-   Hackathons, details, applications, and team matching.
-   Messages/direct conversations.
-   Notifications.

Some future Alumni frontend features have been postponed. Do not invent
additional features or force postponed UI work into the initial backend
scope. Reconfirm exact fields and actions from the current frontend
before implementing each module.

------------------------------------------------------------------------

## 3. Development roadmap: start to finish

## Phase 0 -- Requirements audit and backend design

**Goal:** Convert the current frontend and agreed product rules into an
implementable backend specification.

### Tasks

1.  Inspect the latest frontend source and identify all pages, forms,
    actions, fields, and state transitions.
2.  Distinguish implemented UI, mock data, local-storage data, and
    actual persisted behavior.
3.  List every domain entity and its fields.
4.  Define relationships and cardinalities.
5.  Create a role-permission matrix for all four roles.
6.  Document workflows and allowed status transitions.
7.  Identify which features are in scope now and which are postponed.
8.  Design the PostgreSQL schema and ER diagram.
9.  Define API endpoints, request DTOs, response DTOs, and error
    responses.
10. Record unresolved product decisions instead of silently assuming
    answers.

### Expected deliverables

-   Entity inventory.
-   ER diagram.
-   Role-permission matrix.
-   Workflow diagrams.
-   API endpoint inventory.
-   Feature status/reconciliation document.
-   Initial database migration plan.

**Exit criteria:** The schema and API design have been reviewed against
the current frontend and agreed requirements.

## Phase 1 -- Spring Boot project foundation

**Goal:** Create a clean, runnable backend connected to Supabase
PostgreSQL.

### Suggested dependencies

-   Spring Web
-   Spring Security
-   OAuth2 Resource Server
-   Spring Data JPA
-   PostgreSQL Driver
-   Spring Boot Validation
-   Flyway
-   Spring Boot Actuator
-   Springdoc OpenAPI
-   MapStruct
-   Lombok (optional)
-   Spring Boot Test

Use Java 17 and Maven.

### Suggested package structure

``` text
com.vistara
├── config
├── security
├── common
│   ├── exception
│   ├── response
│   └── util
├── auth
├── user
├── profile
├── admin
├── community
├── feed
├── connection
├── project
├── question
├── hackathon
├── messaging
└── notification
```

Within each domain module, organize code by controller, service,
repository, entity, DTO, mapper, and enums as appropriate.

### Tasks

1.  Generate the Spring Boot 3 project.
2.  Configure Java 17 and Maven.
3.  Configure application profiles and environment variables.
4.  Connect to Supabase PostgreSQL using the appropriate connection
    settings.
5.  Configure connection pooling appropriately for the selected Supabase
    connection mode.
6.  Add Flyway and create the initial migration.
7.  Add a health endpoint.
8.  Add global exception handling.
9.  Define consistent API response and error formats.
10. Configure Swagger/OpenAPI.
11. Add structured logging without logging passwords, tokens, or
    secrets.
12. Add a basic backend test.

**Exit criteria:** Application starts, database connection works,
migrations run, health endpoint responds, and Swagger loads.

## Phase 2 -- Supabase Auth integration and Spring Security

**Goal:** Secure every protected API using Supabase-issued JWTs.

### Tasks

1.  Configure Supabase project URL and public verification
    configuration.
2.  Confirm JWT signing algorithm and signing-key configuration.
3.  Configure Spring Security as an OAuth2 Resource Server.
4.  Validate JWT signature, issuer, expiration, and any required
    audience.
5.  Extract the Supabase user UUID from the `sub` claim.
6.  Load the matching Vistara account from PostgreSQL.
7.  Map the Vistara role to Spring Security authorities.
8.  Configure public endpoints and protected endpoints.
9.  Configure method-level authorization where appropriate.
10. Implement consistent `401 Unauthorized` and `403 Forbidden`
    responses.
11. Test missing, malformed, expired, invalid-signature, and valid
    tokens.
12. Test that changing frontend-supplied role values cannot grant
    privileges.

### Important rules

-   Supabase Auth generates tokens.
-   Spring Security validates tokens.
-   Vistara PostgreSQL is the source of truth for application roles.
-   Never trust a role sent in a request body or editable frontend
    state.
-   Never expose Supabase service-role/secret keys in the frontend.
-   Do not store user passwords in `app_users` or other Vistara tables.

### Security tests

-   Unauthenticated request to protected endpoint → rejected.
-   Invalid or expired JWT → rejected.
-   Valid Student token on Student endpoint → permitted where
    authorized.
-   Valid Student token on Admin endpoint → forbidden.
-   Valid Admin token on Admin endpoint → permitted.
-   Suspended account → blocked according to account-status policy.

**Exit criteria:** JWT validation and four-role authorization work
before business features are added.

## Phase 3 -- Core user accounts and profiles

**Goal:** Implement Student and Alumni application accounts linked to
Supabase identities.

### Tasks

1.  Implement Student registration using Supabase Auth.
2.  Implement Alumni registration using Supabase Auth.
3.  Keep registration restricted to Student and Alumni.
4.  Implement common login through Supabase Auth.
5.  Create the Vistara `app_users` record linked to the Supabase UUID.
6.  Implement account status handling.
7.  Implement Student profile creation and updates.
8.  Implement Alumni profile creation and updates.
9.  Implement profile retrieval and editing.
10. Implement profile-picture storage integration if required.
11. Implement user directory/search based on the actual frontend
    filters.
12. Implement profile visibility and data validation rules.

### Suggested core tables

-   `app_users`
-   `student_profiles`
-   `alumni_profiles`
-   `branches` or the appropriate branch reference structure

Use a unique constraint on `supabase_user_id`. Keep role-specific
profile data in the appropriate profile table rather than creating one
table with many unrelated nullable fields.

### Important rules

-   The backend must assign the role based on the allowed registration
    flow, not accept arbitrary role escalation from the client.
-   A user cannot register as Community or Admin through public
    registration.
-   Student verification is not the same as account activation.
-   Avoid duplicate application accounts for the same Supabase identity.

**Exit criteria:** Student and Alumni can register, log in, retrieve and
update their profiles, and access only permitted APIs.

## Phase 4 -- Admin account provisioning and user management

**Goal:** Establish controlled Admin access and implement the agreed
user-management foundation.

### Tasks

1.  Define a controlled Admin provisioning process.
2.  Create the initial Admin account through a secure setup procedure.
3.  Ensure public registration cannot create Admin accounts.
4.  Implement Admin user listing and search.
5.  Implement account status changes such as suspension/reactivation
    where agreed.
6.  Implement user detail retrieval.
7.  Implement Student verification management.
8.  Record who performed administrative changes and when.
9.  Add authorization checks to every Admin operation.

### Student verification

Keep verification separate from login and account status:

-   `verification_status` or an equivalent explicit field.
-   Admin can mark a Student verified or unverified.
-   Verification changes must not silently change the account's role or
    login status.

**Exit criteria:** Only provisioned Admin accounts can access Admin
operations, and user/verification management works.

## Phase 5 -- Community request and Community account provisioning

**Goal:** Implement the complete request, review, approval, rejection,
and notification workflow.

### Student request flow

1.  Authenticated Student opens the Communities section.
2.  Backend identifies the Student from the JWT.
3.  Backend obtains existing Student details from the database.
4.  Student submits Community-specific details, a separate Community
    email, and Community password.
5.  Backend validates the request and checks relevant uniqueness
    constraints.
6.  Store the request and its state.
7.  Securely provision or prepare the separate Supabase Auth identity
    using a supported approach that preserves the agreed credentials.
8.  Ensure a pending Community identity cannot access protected Vistara
    features.

### Admin review flow

1.  Admin lists pending Community requests.
2.  Admin views request details and requester information.
3.  Admin approves or rejects the request.
4.  On approval:
    -   Activate the Community account.
    -   Create/link the Community application account.
    -   Assign the requesting Student as the default Community Head.
    -   Record the Admin reviewer and review timestamp.
    -   Create an approval notification for the Student.
5.  On rejection:
    -   Record the rejection reason.
    -   Record the Admin reviewer and review timestamp.
    -   Create a rejection notification containing the reason.
    -   Keep the Community identity unable to access Vistara.

### Suggested tables

-   `community_requests`
-   `communities`
-   `community_managers` or an equivalent manager relationship
-   `notifications`

The request should record the requester, proposed Community details,
Community email, Supabase identity reference when provisioned, status,
reviewer, review time, and rejection reason.

### Credential and transaction considerations

-   Supabase Auth owns password storage and password hashing.
-   Do not store plaintext Community passwords in PostgreSQL, logs, DTO
    persistence, or request records.
-   Do not duplicate the password hash in Vistara tables.
-   A Supabase Auth operation and a PostgreSQL transaction are not one
    shared atomic transaction. Design retries, idempotency, and failure
    recovery for partial failures.
-   Decide how rejected pending identities are disabled or removed
    during the later security-hardening phase, as agreed.

**Exit criteria:** Student request, Admin review, Community identity
activation, default Community Head assignment, and both notification
outcomes work end to end.

## Phase 6 -- Community login, dashboard, and membership management

**Goal:** Allow the approved Community identity to operate its Community
account and manage membership applications.

### Community account

-   Community logs in through the common login experience using its
    separate Community email and password.
-   Supabase Auth authenticates the identity.
-   Spring Security validates the token.
-   Backend loads the `COMMUNITY` role and the associated Community
    record.
-   Community identity must not be treated as the personal Student
    identity of its Head.

### Membership application flow

1.  Student views a Community.
2.  Student submits an application to join.
3.  Backend creates a pending membership application.
4.  The relevant Community Head sees the application after logging in to
    the Community account.
5.  Community Head approves or rejects it.
6.  Backend records the decision and updates membership state.
7.  Student receives the appropriate status notification if required by
    the agreed UI.

### Suggested tables

-   `community_memberships` or `community_membership_applications`
-   `community_managers`
-   `communities`

Use explicit membership states such as `PENDING`, `APPROVED`, and
`REJECTED` if these match the final UI. Define uniqueness constraints to
prevent duplicate active/pending applications.

### Community dashboard features

Reconcile the exact current frontend controls, then implement the
features that exist there, including as applicable:

-   Community announcements/discussions.
-   Member management.
-   Tasks.
-   Events.
-   Resources.
-   Meetings.
-   Dashboard analytics.

Do not assume every dashboard action is fully implemented in the
inspected source; verify each one before defining its API.

**Exit criteria:** Community login works, the correct Community is
resolved from the identity, and Community Heads can review membership
applications and operate the agreed dashboard features.

## Phase 7 -- Shared Home Feed and announcements

**Goal:** Implement one coherent feed model for normal posts and
official announcements.

### Tasks

1.  Inspect the current feed UI and define post fields.
2.  Implement post creation for permitted roles.
3.  Enforce that Students cannot create ordinary feed posts.
4.  Implement Alumni and Community post creation according to the agreed
    UI.
5.  Implement official Admin announcements using the shared feed model.
6.  Implement post retrieval and pagination.
7.  Implement post detail and update/delete rules.
8.  Implement audience targeting.
9.  Implement branch targeting.
10. Implement Admin pin/unpin of another user's post.
11. Preserve the original author when a post is pinned.
12. Implement feed ordering and pinned-post behavior.
13. Add post validation and ownership/permission checks.

### Audience rules

Support the agreed combinations:

-   Students only.
-   Alumni only.
-   Students and Alumni.
-   All applicable branches.
-   Selected branches.

Model audience targeting explicitly, rather than relying only on
frontend filtering.

### Suggested tables

-   `posts`
-   `post_audiences` or equivalent audience representation
-   `post_branch_targets` or equivalent branch targeting
-   `post_attachments`
-   `post_pins` or an equivalent pin relationship

Do not overwrite a post's author when Admin pins it. Keep pinning as a
separate administrative relationship or state with the pinning Admin and
timestamp.

**Exit criteria:** The Home Feed and announcements share the intended
post model, and role/audience/pinning rules are enforced on the backend.

## Phase 8 -- Connections and user discovery

**Goal:** Implement student/alumni discovery and connection workflows
supported by the frontend.

### Tasks

1.  Implement directory listing and filtering.
2.  Implement profile search.
3.  Implement connection requests if present in the current UI.
4.  Implement accept/reject/cancel workflows where supported.
5.  Implement connection listing and removal where supported.
6.  Enforce valid sender/recipient and duplicate-request rules.
7.  Add pagination and search indexes as needed.

### Possible table

-   `user_connections` or a request/status model that supports the exact
    UI workflow.

**Exit criteria:** Directory and connection actions work with persisted
data and correct permissions.

## Phase 9 -- Projects and collaboration

**Goal:** Replace project-related mock data with persistent APIs.

### Tasks

1.  Inspect project creation and detail forms.
2.  Define project fields and ownership.
3.  Implement project create/read/update/delete rules supported by the
    UI.
4.  Implement project members/collaborators if present.
5.  Implement skills, technologies, categories, and status fields as
    appropriate.
6.  Implement deployed links and repository links with validation.
7.  Implement project discovery, search, filters, and pagination.
8.  Implement attachments/images if present.
9.  Enforce ownership and collaboration permissions.

### Possible tables

-   `projects`
-   `project_members`
-   `project_attachments`

Do not invent extra project workflow states until they are confirmed by
the UI or requirements.

**Exit criteria:** Project pages and actions use backend data and
enforce ownership/collaboration rules.

## Phase 10 -- Questions and technical discussions

**Goal:** Implement the Questions feature identified in the frontend.

### Tasks

1.  Inspect question creation and detail UI.
2.  Define question fields, tags, categories, and status.
3.  Implement question creation and retrieval.
4.  Implement search, filters, and pagination.
5.  Implement answers/comments if they exist in the actual frontend.
6.  Implement edit/delete permissions.
7.  Implement moderation rules where required.
8.  Validate tags and category values against agreed enums/reference
    data.

### Possible tables

-   `questions`
-   `question_tags` or a normalized tag relationship
-   `question_answers` if supported by the UI

**Exit criteria:** Question-related UI actions work with persistent
backend data.

## Phase 11 -- Hackathons and team matching

**Goal:** Implement the student-facing Hackathon functionality.

Removing a Hackathons navigation module from the Admin Dashboard does
**not** mean removing student-facing Hackathon features.

### Tasks

1.  Inspect Hackathon listing and detail pages.
2.  Define Hackathon fields and status.
3.  Implement Hackathon listing/detail APIs.
4.  Implement applications or participation requests.
5.  Implement team matching features.
6.  Implement team application/review actions supported by the frontend.
7.  Enforce application deadlines and valid state transitions if the
    product requires them.
8.  Implement ownership and role restrictions.
9.  Add notification events for relevant application/team changes if
    required.

### Possible tables

-   `hackathons`
-   `hackathon_applications`
-   `hackathon_teams`
-   `hackathon_team_members`
-   `team_join_requests` or equivalent, depending on the actual UI

**Exit criteria:** Student-facing Hackathon browsing, application, and
team workflows function through the backend.

## Phase 12 -- Direct messaging and Supabase Realtime

**Goal:** Implement persistent conversations and secure live message
delivery.

### Responsibility split

-   Spring Boot: conversation creation, participant management, access
    rules, message business rules, and any REST operations required by
    the UI.
-   PostgreSQL: persistent conversation and message data.
-   Supabase Realtime: live delivery and subscription updates.
-   Supabase Auth JWT: authenticates the Realtime connection.

### Tasks

1.  Inspect current conversation and messaging UI.
2.  Define who can message whom based on product requirements.
3.  Design conversations and participants.
4.  Define message persistence and ordering.
5.  Implement conversation creation/listing APIs.
6.  Implement message history retrieval and pagination.
7.  Implement message sending through the chosen persistence flow.
8.  Configure Realtime subscriptions.
9.  Configure Realtime authorization policies so only conversation
    participants can subscribe/read relevant events.
10. Ensure refreshed Supabase access tokens are supplied to Realtime.
11. Test multiple users and unauthorized channel access.
12. Add read/delivery status only if supported by the frontend
    requirements.

### Possible tables

-   `conversations`
-   `conversation_participants`
-   `messages`

Do not assume that validating a token in Spring Boot automatically
secures Realtime. Realtime channel policies must independently restrict
access using the authenticated identity and conversation membership.

**Exit criteria:** Messages persist, authorized participants receive
live updates, and non-participants cannot access conversation channels.

## Phase 13 -- Notifications

**Goal:** Provide a consistent notification system across Vistara.

### Notification triggers may include

-   Community request approved/rejected.
-   Community membership application submitted/approved/rejected.
-   Connection request and response.
-   Relevant project/team application events.
-   Hackathon/team updates.
-   Messages, if the UI uses notifications for them.
-   Admin announcements or other events supported by the frontend.

### Tasks

1.  Define notification types.
2.  Define recipient and related-resource references.
3.  Implement notification creation.
4.  Implement notification listing and pagination.
5.  Implement unread/read state.
6.  Implement mark-as-read and mark-all-as-read if present.
7.  Ensure notifications are created only for valid recipients.
8.  Add appropriate indexes and retention rules if required.
9.  Integrate notification creation with business workflows.

### Suggested table

-   `notifications`

Use a consistent event/notification service so feature modules do not
each implement unrelated notification logic.

**Exit criteria:** Notifications are persisted, delivered to the correct
user, and the UI can retrieve and update their read status.

## Phase 14 -- Admin moderation and audit capabilities

**Goal:** Complete the agreed Admin functionality beyond the initial
account-management phase.

### Tasks

1.  Reconcile all Admin Dashboard features with the latest frontend.
2.  Implement post moderation and relevant content controls.
3.  Implement user suspension/reactivation according to agreed rules.
4.  Implement Community request review history.
5.  Implement verification history if required.
6.  Implement audit records for sensitive Admin actions.
7.  Enforce Admin-only access on every operation.
8.  Ensure Admin actions preserve original content authorship and
    relevant history.

### Possible table

-   `audit_logs`

Do not add a separate Admin Communities or Admin Hackathons management
module merely because those domains exist. The agreed Admin navigation
currently excludes those modules; Community Requests remain.

**Exit criteria:** Agreed Admin actions are implemented, authorized, and
auditable where appropriate.

## Phase 15 -- File and media integration

**Goal:** Support frontend media features safely.

### Tasks

1.  Identify all image/file upload controls in the current frontend.
2.  Decide which assets belong in Supabase Storage.
3.  Define bucket structure and access policies.
4.  Implement safe upload authorization.
5.  Validate file type and size.
6.  Define public versus private asset access.
7.  Store only relevant file metadata and storage paths in PostgreSQL.
8.  Test unauthorized upload and retrieval attempts.

Do not store large binary files directly in relational tables unless
there is a specific justified requirement.

**Exit criteria:** All required media controls use secure, tested
storage paths and policies.

## Phase 16 -- Frontend integration

**Goal:** Replace mock/local-storage flows with backend APIs
systematically.

### Tasks

1.  Create a frontend API service layer.
2.  Configure the Supabase client for Auth.
3.  Attach the current Supabase access token to Spring Boot API
    requests.
4.  Handle token refresh and expired sessions.
5.  Connect registration and login.
6.  Connect profile and directory pages.
7.  Connect Community request and Admin review flows.
8.  Connect Community login and dashboard.
9.  Connect membership applications.
10. Connect Home Feed and announcements.
11. Connect connections, projects, and questions.
12. Connect Hackathons and team matching.
13. Connect messages and Realtime.
14. Connect notifications.
15. Remove obsolete mock/local-storage behavior only after the
    replacement is tested.
16. Audit and remove legacy Coordinator role assumptions.
17. Confirm that the frontend cannot grant itself permissions by
    changing local state.

Integrate one feature at a time. Avoid replacing all frontend state
management in one large change.

**Exit criteria:** Every in-scope frontend action uses the intended
backend or Supabase service, and mock-only flows have been identified
and replaced.

## Phase 17 -- Testing, security review, and data integrity

**Goal:** Verify that the application works correctly across roles and
workflows.

### Backend tests

-   Unit tests for services and business rules.
-   Repository tests for database queries and constraints.
-   Controller/API tests.
-   JWT validation tests.
-   Role and resource authorization tests.
-   Workflow tests for Community requests and membership applications.
-   Feed audience and pinning tests.
-   Messaging participant-access tests.
-   Notification tests.
-   Integration tests against a suitable test database/environment.

### Role-based test matrix

Test the same protected operations with:

-   Unauthenticated user.
-   Student.
-   Alumni.
-   Community.
-   Admin.
-   Suspended account where applicable.

### Data integrity checks

-   Unique Supabase identity mapping.
-   Valid foreign keys.
-   No duplicate membership applications where prohibited.
-   Valid status transitions.
-   Correct ownership and authorship.
-   Correct audience filtering.
-   Correct Community Head relationship.
-   No password or token leakage in logs or application tables.

### Security review

-   JWT signature and issuer validation.
-   Secret management and environment configuration.
-   CORS configuration.
-   Input validation.
-   SQL injection prevention through parameterized/JPA operations.
-   Rate limiting where appropriate.
-   File upload restrictions.
-   Realtime authorization policies.
-   Admin endpoint protection.
-   Rejected/pending Community identity access restrictions.

**Exit criteria:** Critical workflows and access-control tests pass, and
security issues found during review are addressed or documented.

## Phase 18 -- Deployment and production readiness

**Goal:** Deploy the backend and prepare Vistara for real usage.

### Tasks

1.  Select the backend hosting platform.
2.  Configure production environment variables and secrets.
3.  Configure production Supabase connection settings.
4.  Configure allowed frontend origins.
5.  Configure Supabase Auth redirect URLs and site URL.
6.  Configure JWT verification for production.
7.  Run Flyway migrations in the correct deployment process.
8.  Configure health checks and logs.
9.  Configure backups and database recovery expectations.
10. Configure monitoring and error reporting.
11. Test the production frontend-to-backend flow.
12. Test Realtime and Storage policies in production.
13. Document deployment and rollback steps.

**Exit criteria:** The production backend is reachable, securely
configured, connected to Supabase, and verified through real frontend
workflows.

------------------------------------------------------------------------

## 4. Suggested initial database domain inventory

This is a planning inventory, not a final schema. Exact columns,
constraints, and relationships must be derived from the latest frontend
and requirements audit.

  -------------------------------------------------------------------------
  Domain                              Candidate tables
  ----------------------------------- -------------------------------------
  Identity and accounts               `app_users`

  Student and Alumni profiles         `student_profiles`, `alumni_profiles`

  Academic reference data             `branches` or equivalent

  Community requests                  `community_requests`

  Communities                         `communities`, `community_managers`

  Community membership                `community_membership_applications`
                                      or `community_memberships`

  Community operations                Tables for announcements/discussions,
                                      tasks, events, resources, meetings as
                                      supported by UI

  Feed                                `posts`, audience/branch targeting
                                      tables, `post_attachments`,
                                      `post_pins`

  Connections                         `user_connections` or a
                                      request/status model

  Projects                            `projects`, `project_members`,
                                      `project_attachments`

  Questions                           `questions`, tags and answers if
                                      supported

  Hackathons                          `hackathons`,
                                      `hackathon_applications`, team tables
                                      and join requests if supported

  Messaging                           `conversations`,
                                      `conversation_participants`,
                                      `messages`

  Notifications                       `notifications`

  Administration                      `audit_logs`
  -------------------------------------------------------------------------

### Core modelling principles

-   Use the Supabase Auth UUID as the external identity link in
    `app_users`.
-   Keep application roles in Vistara PostgreSQL.
-   Keep Student and Alumni profile data in role-appropriate profile
    tables.
-   Represent Community accounts separately from their requesting
    Student accounts.
-   Represent Community Head assignment explicitly.
-   Represent Community membership as an application/approval lifecycle.
-   Keep post authorship separate from Admin pinning.
-   Model audience targeting explicitly.
-   Use foreign keys, unique constraints, indexes, and database
    migrations.
-   Do not add tables solely because they appear in this preliminary
    list; confirm each against actual requirements.

------------------------------------------------------------------------

## 5. Suggested API grouping

The exact routes and payloads should be finalized in Phase 0. These are
domain groupings, not a claim that the endpoints already exist.

  ------------------------------------------------------------------------
  API group                            Responsibility
  ------------------------------------ -----------------------------------
  `/api/v1/users`                      Current user, user details,
                                       directory

  `/api/v1/profiles`                   Student and Alumni profiles

  `/api/v1/admin/users`                Admin user management and
                                       verification

  `/api/v1/admin/community-requests`   Review Community requests

  `/api/v1/community-requests`         Student Community request
                                       submission/status

  `/api/v1/communities`                Community discovery and details

  `/api/v1/community/memberships`      Membership applications and
                                       decisions

  `/api/v1/community/dashboard`        Community operational features

  `/api/v1/posts`                      Shared Home Feed posts

  `/api/v1/announcements`              Only if separate route semantics
                                       are useful; retain shared post
                                       model

  `/api/v1/connections`                Connection workflows

  `/api/v1/projects`                   Project discovery and management

  `/api/v1/questions`                  Questions and related discussion

  `/api/v1/hackathons`                 Hackathons and applications

  `/api/v1/conversations`              Conversation management

  `/api/v1/messages`                   Message history and related REST
                                       operations

  `/api/v1/notifications`              Notification listing and read state
  ------------------------------------------------------------------------

------------------------------------------------------------------------

## 6. Recommended development and Git workflow

For each phase:

1.  Create a feature branch.
2.  Implement only the current phase's scope.
3.  Run the application and relevant tests.
4.  Test APIs with Swagger or an API client.
5.  Review database migrations and generated SQL effects.
6.  Inspect authorization behavior using different roles.
7.  Commit the completed phase with a clear message.
8.  Merge only after the phase is verified.

Keep secrets out of Git. Use environment variables and an example
configuration file containing placeholders only.

Avoid making large, unrelated changes while implementing one module.

------------------------------------------------------------------------

## 7. What to do first

Start with **Phase 0**, not entity generation or controller creation.

The first practical tasks are:

1.  Obtain the latest frontend source, including the unpushed Admin
    changes.
2.  Obtain and review the complete `BACKEND_REQUIREMENTS2.md` if it has
    been generated.
3.  Reconcile the document with the actual current frontend.
4.  Finalize the entity inventory, ER diagram, permissions, and API
    contract.
5.  Then create the Spring Boot project in Phase 1.

The earlier repository inspection covered selected files on the `main`
branch, not every current local change or every control in the frontend.
The latest source and requirements document must therefore be checked
before treating the schema as final.

------------------------------------------------------------------------

## 8. Completion definition

Vistara backend development is complete when:

-   Student and Alumni can register and log in through Supabase Auth.
-   Community and Admin accounts can only be provisioned through their
    controlled workflows.
-   Spring Security validates Supabase JWTs on protected requests.
-   The four Vistara roles are enforced by the backend.
-   Student and Alumni profiles and directories work.
-   Community request, approval/rejection, Community login, and
    membership workflows work.
-   Community dashboard features in scope work.
-   Home Feed, official announcements, audience targeting, and pinning
    work.
-   Connections, projects, questions, and Hackathon features in scope
    work.
-   Messaging persists and uses secure Supabase Realtime delivery.
-   Notifications work.
-   Admin features agreed for Vistara work.
-   Required media uses secure Storage policies.
-   Frontend mock flows have been replaced for in-scope features.
-   Tests verify the important workflows and permissions.
-   Production deployment, monitoring, and recovery procedures are
    documented.

**Development rule:** Build incrementally, verify each phase, and do not
move forward with an unstable authentication, authorization, or data
model foundation.
