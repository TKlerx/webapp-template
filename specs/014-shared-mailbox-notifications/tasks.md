# Tasks: Shared Mailbox Notifications

**Input**: Design documents from `/specs/014-shared-mailbox-notifications/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/mail-service.md, quickstart.md
**Required Context**: Review `/CONTINUE.md` before task execution and update `CONTINUE.md` plus `CONTINUE_LOG.md` when project state materially changes.

**Tests**: Preserve the existing unit, integration, worker, and browser coverage. Each open task lists the behavior to regress or verify.

**Organization**: Completed tasks retain their IDs. The remaining work is grouped by story with execution order below.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Next.js application code lives in `src/`
- Unit and integration tests live in `tests/`
- Feature docs live in `docs/`
- Worker code and tests live under `worker/`

## Phase 1: Setup (Mail Foundation)

**Purpose**: Establish the reusable mail service surface and Graph-backed implementation.

- [x] T001 Create the mail abstraction module under `src/lib/mail/`
- [x] T002 [P] Define provider-neutral mail types and the `MailClient` contract in `src/lib/mail/types.ts`
- [x] T003 [P] Implement provider resolution and configuration checks in `src/lib/mail/provider.ts`
- [x] T004 [P] Implement the Microsoft Graph mail provider in `src/lib/mail/graph.ts`
- [x] T005 Export the mail module surface from `src/lib/mail/index.ts`

---

## Phase 2: Foundational Validation and Docs

**Purpose**: Verify the abstraction works as a stable dependency for later notification features.

- [x] T006 [P] Add provider-resolution coverage in `tests/unit/mail-provider.test.ts`
- [x] T007 [P] Add Graph mail client coverage in `tests/unit/graph-mail.test.ts`
- [x] T008 Update operator/developer docs in `.env.example`, `README.md`, and `docs/mail.md`
- [x] T009 Run validation for the mail foundation with `pnpm exec tsc --noEmit`, `pnpm exec vitest run tests/unit/mail-provider.test.ts tests/unit/graph-mail.test.ts`, and `.\validate.ps1 all`

**Checkpoint**: The repository has a documented, tested, provider-neutral Graph mail foundation that other features can consume.

---

## Phase 3: User Story 1 - Automatic Event Notifications (Priority: P1)

**Goal**: Application events produce durable, localized notification emails without blocking the triggering action.

**Independent Test**: Trigger a supported event such as a role change, verify a notification record is queued, processed asynchronously, and reflected in delivery status.

### Tests for User Story 1

- [x] T010 [P] [US1] Add notification service unit coverage in `tests/unit/notifications/`
- [x] T011 [P] [US1] Add notification route/service integration coverage in `tests/integration/`
- [x] T012 [P] [US1] Add end-to-end coverage for an event-triggered notification flow in `tests/e2e/`

### Implementation for User Story 1

- [x] T013 [US1] Add persistent notification event and notification models, now maintained in `prisma/schema.prisma`
- [x] T014 [US1] Create notification delivery and retry services under `src/services/notifications/`
- [x] T015 [US1] Integrate local user creation, role changes, and status changes with notification creation in `src/services/api/user-admin.ts`. Scope assignment and first-time SSO creation are tracked in T033 and T039.
- [x] T016 [US1] Add localized email template rendering under `src/lib/mail/templates/`
- [x] T017 [US1] Queue asynchronous delivery using the existing background-job/worker patterns

**Checkpoint reached**: The four event types queue localized email for asynchronous delivery, including new Azure SSO accounts.

---

## Phase 4: User Story 2 - Notification Preferences and Management (Priority: P2)

**Goal**: Administrators can manage notification types and inspect delivery outcomes.

**Independent Test**: Toggle a notification type off, trigger the event, and verify that no email is sent while the log still reflects the decision.

### Tests for User Story 2

- [x] T018 [P] [US2] Add API/service tests for notification settings and log filtering in `tests/integration/`
- [x] T019 [P] [US2] Add UI coverage for notification settings and log views in `tests/e2e/`

### Implementation for User Story 2

- [x] T020 [US2] Add notification type configuration persistence and services under `prisma/` and `src/services/notifications/`
- [x] T021 [US2] Add admin notification log and settings routes under `src/app/api/notifications/`
- [x] T022 [US2] Add notification settings and log UI under `src/app/(dashboard)/` and supporting components under `src/components/`
- [x] T023 [US2] Add RBAC-aware avatar admin navigation and i18n strings for notification management in `src/components/ui/UserMenu.tsx` and `src/i18n/messages/*.json`

**Checkpoint reached**: Platform admins can manage recipient rules and page through the log. Scope admins can view attributed records within their assigned scopes.

---

## Phase 5: User Story 3 - Receive and Process Incoming Emails (Priority: P3)

**Goal**: The system ingests inbound shared mailbox messages, stores them, and processes bounce/reference workflows.

**Independent Test**: Send a message to the shared mailbox, run the worker poll cycle, and verify the inbound message is persisted and processed correctly.

### Tests for User Story 3

- [x] T024 [P] [US3] Add worker and inbound-processing tests under `worker/tests/` and `tests/integration/`
- [x] T025 [P] [US3] Add regression coverage for bounce correlation and reference matching in `tests/unit/`

### Implementation for User Story 3

- [x] T026 [US3] Add inbound-email persistence models, now maintained in `prisma/schema.prisma`
- [x] T027 [US3] Implement processing and deduplication for a queued shared mailbox poll in `worker/src/starter_worker/main.py`. Automatic scheduling is tracked in T035.
- [x] T028 [US3] Add bounce/NDR correlation and notification status updates in `src/services/notifications/`
- [x] T029 [US3] Add reference-matching hooks for downstream application linkage in `src/services/notifications/` or a dedicated inbound module

**Checkpoint reached**: The worker schedules mailbox polls when configured and processes messages, including bounce correlation and reference extraction.

---

## Phase 6: Polish & Governance

**Purpose**: Keep spec tracking, continuity, and repo docs aligned with feature progress.

- [x] T030 [Governance] Add the missing implementation-spec package for feature 014 in `specs/014-shared-mailbox-notifications/`
- [x] T031 [Governance] Update `ACTIVE_SPECS.md`, `CONTINUE.md`, and `CONTINUE_LOG.md` to reflect that the Graph mail foundation is complete but the broader feature remains open
- [ ] T032 [Governance] After T038 and all implementation tasks pass, remove Spec 014 from `ACTIVE_SPECS.md` and record closure in `CONTINUE.md` and `CONTINUE_LOG.md`.

---

## Dependencies & Execution Order

- **US1 (P1)** Complete T033 and T039 for event coverage. Implement T040 before T041 and T037 so failure paths share the retry and attempt-state rules.
- **US2 (P2)** Apply the recipient rules in T034 to the completed event set. T036 relies on reliable scope attribution from T033. T042 relies on the same access rules as T036.
- **US3 (P3)** T035 reuses the existing inbound processor and worker job store. Its scheduler tests can be prepared independently of the UI tasks.
- **Closeout** T038 follows the three story checkpoints. T032 follows T038.

## Implementation Follow-up (2026-11-29)

The plan reflects the review of `main` at `44a124d`. [The earlier review](completion-review.md) remains the historical baseline.

### US1 — Outbound events and delivery reliability

**Independent check**: Scope changes and first-time SSO creation queue localized mail. An injected provider failure leaves the triggering operation successful and shows the expected retry or terminal outcome with a record of each attempt.

- [x] T033 [US1] Add or wire the authorized scope-assignment mutation in `src/app/api/users/`, queue the event in `src/services/notifications/service.ts`, and persist scope attribution when each supported event is queued using `prisma/schema.prisma` and `prisma/migrations/`. Attribute assignment changes to the scopes added or removed. Support the event in `src/services/notifications/admin.ts` and the five email template locales in `src/lib/mail/templates/notifications.ts`. Assert that add and remove queue once and no-op or denied changes queue nothing in `tests/integration/notification-user-events.test.ts` (FR-002).
- [x] T039 [US1] Use the new-user lifecycle in `src/lib/better-auth.ts` and `src/services/notifications/service.ts` to queue a welcome or approval-pending email for first-time Azure SSO creation. Allow a system event without an acting administrator. Cover first-time creation, repeat sign-in, and linking an existing account in `tests/integration/notification-user-events.test.ts` and the SSO browser flow under `tests/e2e/auth/` (FR-001–FR-003, US1 scenario 2).
- [x] T040 [US1] Implement exponential mail retry delays and a maximum of three total attempts, including stale-claim recovery, in `worker/src/starter_worker/config.py` and `worker/src/starter_worker/db.py`. In `worker/tests/test_main.py`, assert the retry formula and terminal state with a worker retry limit configured above three. Preserve fixed Teams retries (FR-004).
- [x] T041 [US1] Add a per-attempt record in `prisma/schema.prisma` and `prisma/migrations/`, with notification reference, attempt number, time, recipient, event type, and outcome. Record start and finish using the existing job claim fencing in `worker/src/starter_worker/db.py` and `worker/src/starter_worker/main.py`. Assert that failed then accepted delivery retains both attempts and that recovery does not overwrite a completed attempt in `worker/tests/test_main.py` (FR-005).
- [x] T037 [US1] Add mailbox authentication failure classification, affected pending-notification failure status, an in-app platform-admin alert, and provider-aware send pacing in `worker/src/starter_worker/graph_mail.py`, `worker/src/starter_worker/db.py`, and the admin Notifications page under `src/app/(dashboard)/admin/notifications/`. Test throttling and retry guidance, expired or revoked credentials, and unaffected unrelated jobs in `worker/tests/test_main.py`. In `tests/unit/notifications/notification-service.test.ts`, cover one email per recipient for the same logical event across overlapping rules or types, and a safe warning when the target has no address (FR-004, SC-005, operational edge cases).

### US2 — Recipient rules and scoped history

**Independent check**: A platform admin can change who receives a notification. A scope admin can find an authorized older record, with the same scope boundary on the API count, result pages, and lookup.

- [x] T034 [US2] Store per-event recipient rules in `prisma/schema.prisma` and `prisma/migrations/`, preserve existing audiences by default, and apply the rules in `src/services/notifications/service.ts`. Extend the platform-admin settings endpoint and `src/components/notifications/NotificationAdminPanel.tsx` with localized Mantine controls. Test affected-user, acting-admin, role-based, overlapping, and disabled audiences in `tests/integration/notification-admin-api.test.ts` and `tests/e2e/notifications/admin-notifications.spec.ts` (FR-008, FR-009).
- [x] T036 [US2] After T033, add read-only scope-admin navigation, page access, and authorization in `src/components/ui/UserMenu.tsx`, `src/app/(dashboard)/admin/notifications/page.tsx`, and `src/app/api/notifications/route.ts`. Apply current authorized scopes to event-time attribution before counting or reading rows in `src/services/notifications/admin.ts`. Extend API and browser tests to prove other scopes and unattributed records stay hidden from scope admins, even on later pages, and settings remain platform-admin-only (FR-014).
- [x] T042 [US2] Add an authorized direct lookup for an older known notification in `src/app/api/notifications/route.ts`, `src/services/notifications/admin.ts`, and `src/components/notifications/NotificationAdminPanel.tsx`. Verify three clicks from main navigation with an older record past page one, scope denial, and compatibility for existing unpaged callers in `tests/integration/notification-admin-api.test.ts` and `tests/e2e/notifications/admin-notifications.spec.ts` (FR-007, SC-003).

### US3 — Automatic mailbox polling

**Independent check**: With the worker running, a message arriving between polls is stored within one configured interval. Restart and retry cases preserve messages and prevent duplicate processing.

- [x] T035 [US3] Schedule `inbound_mail_poll` at a configurable cadence using `worker/src/starter_worker/config.py`, `worker/src/starter_worker/main.py`, and the PostgreSQL job store in `worker/src/starter_worker/db.py`. Wire the setting through `.env.example`, `docker-compose.yml`, and the worker runtime configuration under `infra/azure/`. In `worker/tests/test_main.py`, test interval boundaries, overlapping-worker protection, restart and failure recovery, deduplication, bounce outcomes, and entity links (FR-011, FR-012, SC-006).

### Completion and documentation

- [ ] T038 [Governance] Run repository validation and record SC-001–SC-006 evidence in `specs/014-shared-mailbox-notifications/completion-review.md`, covering the two-minute outbound target, first/second-attempt success rate, three-click lookup, all five locales, mail-outage isolation, and inbound timing. Use authorized live mailbox or measured operational evidence for provider outcomes and record the sample and permanent-failure exclusions. Update `docs/mail.md`, `docs/runtime-credentials.md`, and the Spec 014 quickstart and affected contracts. Keep T038 open if required evidence is pending.
