# Tasks: Mantine UI Completion

**Inputs** [Spec](spec.md), [plan](plan.md), [research](research.md), [data model](data-model.md), [API contract](contracts/notification-log.md), and [validation guide](quickstart.md).

Tasks with `[P]` may be prepared independently where indicated. All boxes track future implementation. Spec 014 is still open. Follow the implementation sequencing in [Active Specs](../../ACTIVE_SPECS.md) before starting T001.

## Phase 1 — Setup

- [x] T001 Record implementation authorization and scope in `ACTIVE_SPECS.md` and `CONTINUE.md`. Confirm an isolated production browser setup using `playwright.config.ts` and the [validation guide](quickstart.md).

## Phase 2 — Baseline

- [x] T002 Inventory first-party legacy imports and consumers across `src/` and `package.json`. Confirm Mantine style layers in `src/app/globals.css`, and run the representative account, Assistant and Notifications cases in `tests/e2e/` before component changes.

## Phase 3 — US1 Account menu and shared controls (P1, MVP)

**Independent check.** With a user and a platform-admin fixture, operate the avatar menu at desktop and 390 px. Verify role-gated links, keyboard and touch, Escape, locale and theme persistence, native submit actions, retry and announced feedback.

- [x] T003 [P] [US1] Extend `tests/e2e/locale-switcher.spec.ts` and `tests/e2e/users/rbac-enforcement.spec.ts` where coverage is missing for keyboard submenu navigation, focus return, mobile touch, and role-filtered destinations. Retain persisted theme and logout tests in `tests/e2e/auth/theme-persistence.spec.ts` and `tests/e2e/auth/logout.spec.ts`.
- [x] T004 [P] [US1] In `tests/e2e/api-docs.spec.ts`, fail the initial Swagger asset load and verify retry reaches the actual documentation content. Check pending sign-out and CLI approval through `tests/e2e/auth/sso-login.spec.ts` and `tests/e2e/auth/cli-sso-flow.spec.ts`.
- [x] T005 [US1] Migrate `src/components/ui/UserMenu.tsx` and its `src/components/ui/ThemeToggle.tsx` item to Mantine Menu. Preserve native links and form submission, avoid nested buttons, and retain role and auth-method gating, visible focus, optimistic theme recovery, and opaque localized menus.
- [x] T006 [P] [US1] Port the app-owned buttons in `src/app/(auth)/pending/page.tsx`, `src/app/cli-login/page.tsx` and `src/components/docs/swagger-ui.tsx`. Preserve base paths, hidden form values, methods and retry behavior. Leave the embedded Swagger renderer in place.
- [x] T007 [P] [US1] Render Mantine core Notification in `src/components/ui/Toast.tsx` and import common styles in `src/app/globals.css`. Preserve the single polite live region, independent dismissal and focus. Verify the real setting-save feedback in `tests/e2e/notifications/admin-notifications.spec.ts`.
- [x] T008 [US1] Run the shared-control checks in [quickstart.md](quickstart.md) after T003–T007. Verify the account menu and variant states in both saved themes and a non-English locale before moving to US2.

## Phase 4 — US2 Assistant controls (P1)

**Independent check.** Open and close the Assistant at desktop and 390 px while preserving drafts, conversation history, voice interruption and the closed-launcher layout.

- [x] T009 [US2] Verify the baseline close and focus behavior in `tests/e2e/assistant.spec.ts`, including Escape immediately after opening, explicit close and outside interaction. Reuse navigation and draft checks in `tests/e2e/assistant-history.spec.ts` and the existing 390 px event-filter regression in `tests/e2e/notifications/admin-notifications.spec.ts`.
- [x] T010 [US2] Port the Assistant buttons, composer and native conversation selector in `src/components/assistant/Assistant.tsx`. Retain the conversation and voice hooks, accessible names, input submission behavior, and responsive launcher placement.
- [x] T011 [US2] Evaluate Mantine Popover in `src/components/assistant/Assistant.tsx` after T010. Use one controlled close path. Port the overlay only if the [parity checks](quickstart.md#assistant) pass. Otherwise retain Radix Popover and document the failed interaction in `specs/024-mantine-ui-completion/research.md`.
- [x] T012 [US2] Run `tests/e2e/assistant.spec.ts`, `tests/e2e/assistant-history.spec.ts`, and the mobile Notifications regression after T011. Verify touch and keyboard at 390 px, desktop placement, named dialog focus, and simulated voice stop and interruption.

## Phase 5 — US3 Notification history (P2)

**Independent check.** An administrator can move past 50 filtered matches and return. Verify tied timestamps across the boundary, rejected and stale requests, empty or disappearing pages, scoped denial and local table scrolling.

- [x] T013 [P] [US3] Extend `tests/integration/notification-admin-api.test.ts` and adjust `src/lib/__mocks__/db.ts` only if needed. Cover the exact legacy payload, opt-in page metadata, invalid and overflow input, same-filter count and data, and access denial before a query.
- [x] T014 [P] [US3] In `tests/e2e/helpers/db.ts` and `tests/e2e/helpers/db-worker.ts`, add bounded bulk seeding for one tied-timestamp fixture with more than 50 matching records plus nonmatching records. Clean up only the fixture data.
- [x] T015 [US3] In `src/services/notifications/admin.ts` and `src/app/api/notifications/route.ts`, implement the [paged contract](contracts/notification-log.md) after T013. Share filter and row mapping logic, preserve unpaged clients, and read count and rows in one snapshot with a fixed 50-row limit and ID tie-breaker.
- [x] T016 [US3] After T015, serve page one from `src/app/(dashboard)/admin/notifications/page.tsx` and wire the existing request guard in `src/components/notifications/NotificationAdminPanel.tsx` to page and filter state. Keep a committed result for recovery, prevent stale updates to rows or errors, and retry the exact failed query. Keep settings mutations independent.
- [x] T017 [US3] After T016, render DataTable and a separate focus-aware pager in `src/components/notifications/NotificationAdminPanel.tsx`. Use layered styles in `src/app/(dashboard)/admin/notifications/notifications.css`, name the internal scroll region, and localize page-scoped summaries, navigation and recovery in `src/i18n/messages/{en,de,es,fr,pt}.json`.
- [x] T018 [US3] After T014, extend `tests/e2e/notifications/admin-notifications.spec.ts` with real API paging and independently known record IDs. Update request matchers to inspect page and filters. Cover stale and failed page requests, filter reset, out-of-range recovery, per-page counters, focus and swipe or scroll at narrow widths, and keep both independent setting-save regressions. Run the API and browser checks after T017.

## Final phase — Cleanup and verification

- [x] T019 After T008, T012 and T018, remove unused first-party wrappers from `src/components/shadcn/` and `src/components/ui/` and obsolete direct dependencies from `package.json` and `pnpm-lock.yaml` only after confirming no consumers. Record any remaining exception in `specs/024-mantine-ui-completion/research.md`. Confirm CSS remains route-scoped using the production output.
- [ ] T020 Verify Audit Trail paging, focus and CSV/PDF exports in `tests/e2e/audit-trail.spec.ts`. Verify Users, token management and Jobs with the browser files in [quickstart.md](quickstart.md). Run the full production browser suite and repository validation after T019. Record results and provider coverage limits in `CONTINUE.md` and `CONTINUE_LOG.md`, and confirm Validate and Joern at the final PR head.

## Dependencies and implementation strategy

- T001 → T002 before story work. T003 and T004 can be prepared in parallel. After those, port the menu and shared actions in separate reviewable changes. Coordinate the shared stylesheet and notification test edits before T008.
- Ship US1 as the MVP after T008. T009 → T010 → T011 → T012 follows. Keep the overlay probe separate from the control port so the fallback is viable.
- After US2, T013 and T014 can run in parallel. T015 → T016 → T017 is the API-to-UI sequence. The browser scenarios in T018 can be drafted after the fixture, with execution after T017.
- T019 and T020 close the work after all three stories pass. Keep unaffected notification delivery and scope requirements in Spec 014.

## Phase 7: Convergence

- [x] T021 Verify the Mantine Assistant opens in the saved dark theme after switching to German in `tests/e2e/locale-switcher.spec.ts`, per SC-001 (partial).

## Phase 8: Convergence

- [x] T022 Preserve one polite announcement for toasts and leave inline sign-in errors as the focused alerts in `src/components/ui/Toast.tsx`, per US1/AC3 and FR-002 (contradicts).
- [x] T023 Retire the paging test's platform administrator fixture after use in `tests/e2e/notifications/admin-notifications.spec.ts` so the existing last-admin regression runs in isolation, per SC-003 (partial).
