# Implementation Plan: Shared Mailbox Notifications

**Branch**: `014-shared-mailbox-notifications` | **Date**: 2026-04-19 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/014-shared-mailbox-notifications/spec.md`

**Completion review (2026-11-29)**: Reviewed against `main` at `44a124d`. Spec 014 remains in progress. The [October completion review](completion-review.md) records the earlier baseline, and this plan and [tasks](tasks.md) capture the current work.

**Required First Step**: Read `/CONTINUE.md` before planning or implementation so the current handoff context, open risks, and recommended next actions are carried forward.

## Summary

The Graph mail client, asynchronous delivery for local user creation and role/status changes, localized templates, and the platform-admin Mantine notification log and toggles are in place. The log supports bounded server-side paging. When a mailbox poll is queued, the worker ingests mail, deduplicates messages, correlates nondelivery reports, and extracts entity references. The remaining slices complete outbound event coverage and delivery reliability, recipient management and scoped access, and automatic mailbox polling.

## Technical Context

- **Runtime** TypeScript 5.9, Next.js 16 App Router, React 19, Mantine, next-intl, and the existing Python 3.12 worker.
- **Storage** Use PostgreSQL and the single Prisma migration history. Extend the existing notification and configuration models for event scope and recipient rules. Add a durable delivery attempt record linked to the notification. Reuse `BackgroundJob` and `InboundEmail` for polling.
- **Provider** Use the existing Microsoft Graph clients and server-side application credentials for one shared mailbox. The Next.js app queues notifications and the Python worker makes provider calls.
- **Verification** Use Vitest, Playwright, and Python worker tests with disposable PostgreSQL and mocked Graph responses. Use a designated Microsoft 365 mailbox for authorized live acceptance checks.

## Constitution Check

- **Simplicity and duplication (I, III)** Reuse the notification service, role and scope helpers, Graph transport, job claims, and current paged log.
- **Tests and incremental delivery (II, IV)** Verify outbound events and reliability first, then management and polling. Assert behavior at the API, worker, or browser boundary.
- **Sequencing and continuity (V, VI)** Spec 014 is open. Keep it in `ACTIVE_SPECS.md` until completion evidence is recorded.
- **Web UI (VIII–XI)** Preserve base path, role checks, keyboard focus, and responsive behavior. Use Mantine and next-intl for new controls and feedback, and render email in each recipient's saved locale.

## Project Structure

### Documentation (this feature)

```text
specs/014-shared-mailbox-notifications/
|-- plan.md
|-- research.md
|-- data-model.md
|-- quickstart.md
|-- contracts/
|   `-- mail-service.md
`-- tasks.md
```

### Source Code

```text
prisma/schema.prisma and prisma/migrations/
src/lib/better-auth.ts, src/lib/rbac.ts, and src/lib/mail/
src/services/api/user-admin.ts and src/services/notifications/
src/app/api/notifications/ and src/app/(dashboard)/admin/notifications/
src/components/notifications/ and src/components/ui/UserMenu.tsx
worker/src/starter_worker/ and worker/tests/
tests/integration/ and tests/e2e/notifications/
docs/mail.md and docs/runtime-credentials.md
```

Keep event production in the app and delivery and polling in the worker. Use Prisma migrations and the existing PostgreSQL job claim boundaries for durable state.

## Remaining Delivery

### US1 — Complete outbound events and delivery reliability

- Queue scope-assignment notifications for actual additions and removals through an authorized assignment mutation. Record the affected user and the scopes changed by the event. Confirm the assignment and notification are durably recorded, and keep provider calls off the request path.
- Queue one user-created event for a newly created Azure SSO account and render the welcome or approval-pending email for the affected user. Reuse the existing event and localized templates. Represent a system-created account without an acting administrator. Skip repeat sign-ins and account linking where no new user is created.
- For notification delivery, replace linear retry delays with exponential backoff and cap total attempts at three, including stale-claim recovery. Preserve the separate Teams retry policy. Respect provider retry guidance when it requires a later attempt and pace bursts across outbound mail jobs.
- Record each delivery attempt with its notification, recipient, event type, attempt number, timestamp, and outcome. Persist the attempt lifecycle and current notification state under the existing worker claim rules. Keep Graph acceptance and subsequent nondelivery distinct in status and verification.
- Handle mailbox authentication failures with sanitized logs, terminal status for affected pending notifications, and an in-app platform-admin alert that remains available during a mail outage. Verify deduplication for overlapping audiences and multiple notification types for the same logical event. Skip missing recipient addresses and record the warning without exposing raw identity data.

### US2 — Configure recipients and complete scoped history

- Persist per-event rules for the affected user, acting administrator when present, and selected roles. Seed existing events with rules that preserve their current audience. Add controls to the existing Mantine settings and keep management platform-admin-only.
- Attribute events to scopes at event time and limit scope admins to the intersection with their current authorized scopes. Apply the scope restriction to page rows, totals, and direct lookups before returning data. Keep historical events without reliable scope attribution platform-admin-only. Exclude details belonging exclusively to another scope from scoped views.
- Reuse the existing event and status filters, retry behavior, and bounded pager. Preserve the legacy unpaged contract. Provide a direct lookup for an older known notification to satisfy the three-click criterion, subject to the same authorization.

### US3 — Schedule and verify mailbox polling

- Add a configurable mailbox polling interval to the Python worker and its supported deployment configurations. Use the existing PostgreSQL queue and job claim pattern to prevent overlapping mailbox polls and resume after a worker restart. Keep a polling failure isolated from unrelated jobs and retain existing paging, deduplication, bounce correlation, and reference matching.
- Exercise a mailbox message arriving between polls, a restart during processing, and an earlier failed poll. Check that normal intake is available within one configured interval and verify persistence, bounce status, and entity linkage.

### Completion evidence

- Record the outcome of the automated regressions and the SC-001–SC-006 checks. Use an authorized Microsoft 365 test mailbox or measured production evidence for the two-minute delivery target and first/second-attempt success rate. Record the observation period, sample, and permanent-failure exclusions. Keep this verification open when the necessary evidence is unavailable.
- Reconcile the operator guide, environment settings, affected API contracts, and quickstart with the delivered behavior. Record results before closing Spec 014.
