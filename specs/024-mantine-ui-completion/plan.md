# Implementation Plan: Mantine UI Completion

- **Branch** `codex/mantine-ui-completion`
- **Date** 2026-11-29
- **Spec** [spec.md](spec.md)

## Summary

Port the remaining first-party controls in three independently verifiable increments. Start with the account menu and shared actions, then port the Assistant controls and evaluate the overlay, then add server-paged notification history with Mantine DataTable. Keep the existing Audit Trail pager and table.

## Technical context

Next.js 16 App Router, React 19, TypeScript 5.9, Mantine Core and DataTable 9, Tailwind CSS 4, next-intl, Prisma 7 and PostgreSQL. Reuse the existing packages, provider, session guards, route-scoped styles, Vitest and Playwright. Deliverables target the existing responsive web app under a configurable base path. The notification query returns at most 50 rows per request. The design requires no schema migration or additional storage.

## Constitution check

- **Simplicity and duplication.** Keep existing client/server boundaries, native forms and route-local state. Reuse the Audit Trail interaction pattern. Extract shared code only where both screens benefit without coupling their contracts.
- **Test coverage and incremental delivery.** Validate US1 as the first working increment, then US2 and US3. Reuse browser fixtures and test behavior at the UI or API boundary. Validate theme, keyboard, 390 px touch and one non-English locale under a non-root base path.
- **Sequencing.** Spec 014 remains open. Spec 024 is planned and tasked only. Before implementation, follow [Active Specs](../../ACTIVE_SPECS.md) and obtain explicit confirmation to start 024 ahead of 014 if 014 is still open.
- **Post-design recheck.** The only API addition is opt-in notification pagination. Legacy calls, role guards, delivery, persistence and provider contracts are preserved. Replacing the Assistant overlay requires passing the parity checks in [quickstart.md](quickstart.md).

## Implementation sequence

1. **US1 — Account and shared controls.** Port `src/components/ui/UserMenu.tsx` to Mantine Menu and submenu. Preserve Next links, role-filtered destinations, the theme control and the native sign-out form. Port the Pending sign-out, CLI approval and Swagger retry controls in their existing views. Render the existing toast items with Mantine core Notification while keeping the live region, focus behavior and approximately three-second dismissal.
2. **US2 — Assistant.** Port the remaining buttons, conversation selector and composer in `src/components/assistant/Assistant.tsx`. Leave conversation and voice hooks in place. Probe Mantine Popover separately. Adopt it only if it preserves Escape and explicit close, focus restoration, existing outside-interaction behavior and composition, draft and voice state on mobile and desktop. Record a concrete exception if that gate fails.
3. **US3 — Notifications.** Add the opt-in API shape in [contracts/notification-log.md](contracts/notification-log.md), and use the same page-one query for the server-rendered admin route. Keep requested and committed query state distinct. Adopt DataTable for rows and keep a localized pager outside its scroll region, using the Audit Trail focus pattern. Label status cards as page counts. Keep settings mutations independent from log requests.
4. **Cross-cutting checks.** Inventory first-party shadcn/Radix consumers. Remove source wrappers and dependencies only after verifying their consumers, or record a documented exception. Validate Audit Trail focus and exports, Users and token row actions, and Background Jobs responsiveness.

## Project structure

- Shared controls and panels live in `src/components/ui/`, `src/components/assistant/`, `src/components/docs/` and `src/components/notifications/`.
- Server pages, public route handlers and queries stay in `src/app/` and `src/services/notifications/`. New UI labels belong in all five files under `src/i18n/messages/`.
- Browser tests stay in `tests/e2e/` and API contract tests in `tests/integration/`.
- Design references are [research.md](research.md), [data-model.md](data-model.md), the [notification log contract](contracts/notification-log.md), and the [validation guide](quickstart.md). Execution is tracked in [tasks.md](tasks.md).
