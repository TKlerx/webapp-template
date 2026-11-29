# Validation guide — Mantine UI Completion

Use project dependencies and a disposable PostgreSQL database. Docker must be running. With `TEST_DATABASE_URL` unset, the existing Playwright setup provisions and cleans up a dedicated test database. It starts a production build under `/app-starter` by default. Install Chromium with `pnpm exec playwright install chromium` if needed.

## Account and shared controls

```sh
pnpm exec playwright test tests/e2e/locale-switcher.spec.ts tests/e2e/auth/theme-persistence.spec.ts tests/e2e/auth/logout.spec.ts tests/e2e/auth/sso-login.spec.ts tests/e2e/auth/cli-sso-flow.spec.ts tests/e2e/api-docs.spec.ts tests/e2e/users/rbac-enforcement.spec.ts
```

Verify role-appropriate links, locale and theme persistence, Escape and submenu focus, sign-out and approval, and Swagger retry. Check opaque surfaces in both themes, desktop keyboard navigation and touch at 390 px. Verify toast feedback and focus in the notification suite below.

## Assistant

```sh
pnpm exec playwright test tests/e2e/assistant.spec.ts tests/e2e/assistant-history.spec.ts tests/e2e/notifications/admin-notifications.spec.ts
```

Use simulated provider events. For the overlay gate, verify the full panel fits at 390 px, Escape and explicit close preserve focus behavior, outside interaction does not close or discard the current session unexpectedly, and close/reopen and navigation preserve draft and conversation state. Verify voice shutdown on close and existing interruption behavior. Check the 390 px event-filter regression and the desktop launcher.

## Notification history and final regression

```sh
pnpm exec vitest run tests/integration/notification-admin-api.test.ts
pnpm exec playwright test tests/e2e/notifications/admin-notifications.spec.ts tests/e2e/audit-trail.spec.ts tests/e2e/users/user-management.spec.ts tests/e2e/token-management.spec.ts tests/e2e/background-jobs/admin-jobs-dashboard.spec.ts
```

Use 51 or more matching records, including tied timestamps across the page boundary. Confirm both filters, older rows and return, stale-response protection, same-query retry, out-of-range recovery and access denial. At narrow widths, verify internal table scrolling and reachable paging. Confirm per-page summaries and independent settings saves, then verify Audit Trail focus and exports and responsive views for Users, tokens and Jobs.

Before opening the final implementation review, run the repository validation and the full production browser suite for the shared controls. Confirm Validate and Joern on the final PR head and record the UI inventory and any overlay exception.
