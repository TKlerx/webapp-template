# Feature Specification: Mantine UI Completion

- **Branch** `codex/mantine-ui-completion`
- **Created** 2026-11-28
- **Status** Draft
- **Depends On** Spec 023 (Mantine UI Migration)

## User scenarios and acceptance

### US1 — Use the account menu and remaining shared controls (P1)

Signed-in users can reach their account actions, language and theme settings, and role-appropriate destinations from the avatar menu. People waiting for approval or using the CLI approval page can complete their existing actions.

1. Given a keyboard user, opening the account menu, reaching the language submenu, and dismissing it with Escape preserves visible and predictable focus. The same actions are usable by touch at 390 px.
2. Given an account with a saved locale and theme, menu content remains readable, changing either setting persists across reload, and destinations follow the account's role. Sign-out and CLI approval keep their existing form behavior.
3. Given a successful notification settings save, the feedback is readable in either theme, announced politely, and does not steal focus.
4. If the embedded API documentation fails to load, the page still offers a retry that starts a fresh load.

### US2 — Use the Assistant without blocking page controls (P1)

A signed-in user can open the Assistant, switch or create conversations, and use the composer and voice controls on desktop and mobile.

1. At 390 px, the closed launcher stays in the header and the Notifications event filter receives pointer input. Opening the Assistant by keyboard shows the panel within the viewport. Closing it with Escape returns focus to the launcher.
2. Drafts, conversation history, streamed output, and voice interruptions behave as before across navigation and close/reopen. Browser tests can simulate the provider.

### US3 — Browse more than the latest 50 notification results (P2)

A platform administrator can investigate older delivery outcomes without losing the active event and status filters.

1. With more than 50 matching records, including records with identical timestamps, the administrator can reach older matches and return to the previous page. Paging through a fixed fixture has no duplicate or missing rows.
2. Changing either filter resets to the first page of the revised results. An earlier request that finishes late cannot replace the newer result. A failed page load offers a retry for the same page and filters and leaves a way back to the last successful page.
3. The interface distinguishes loading, empty, and failed views. Status counters clearly identify the records they summarize. A narrow phone can reach all columns within the log region without making the entire page scroll horizontally.

### Edge cases

- A filtered result can shrink while the log is open. If its current page disappears, offer a return to a valid page and retain the filters.
- Long labels, email addresses, and notification details remain usable at narrow widths and in a non-English locale.
- Scope administrators and ordinary users keep their existing access restrictions. The open delivery and scoped-access work stays in [Spec 014](../014-shared-mailbox-notifications/spec.md).

## Requirements

- **FR-001** Use Mantine for remaining first-party standard interactive controls and feedback views. Keep native forms, semantic HTML, responsive layout, shared theme tokens, and specialized rendering. A specialized exception needs a documented interaction that an available Mantine component cannot preserve without reimplementation.
- **FR-002** Preserve account destinations, locale and theme persistence, sign-out, approval and authentication behavior, accessible names, keyboard order, visible focus and focus return. Keep menu surfaces opaque in both themes.
- **FR-003** Preserve Assistant conversation, streaming, draft and voice behavior. Keep all controls reachable at narrow widths and preserve the existing closed-launcher placement on mobile and desktop.
- **FR-004** Allow platform administrators to page through matching notification history with both existing filters applied on the server. Keep newest-first ordering with a stable tie-breaker and fetch at most 50 records per page. Keep existing unpaged API callers compatible and retain the current authorization and redaction rules.
- **FR-005** Keep filters and retry context across log paging, and use the latest request to determine what is shown. State explicitly whether counters describe the displayed page or a wider result set. Keep the independently writable event settings separate from log loading and failures.
- **FR-006** Preserve Audit Trail pagination focus, retry, filter state, and CSV/PDF export scope. Use route-scoped component styles and avoid loading DataTable styles on unrelated routes. Remove migrated legacy UI wrappers and dependencies after checking their remaining consumers and build output.

### Component and table decisions

| Surface                                          | Decision                                                                                                                                           | Reason                                                                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Account menu and language submenu                | Use Mantine Menu and its submenu.                                                                                                                  | Keeps the same navigation model with a shared component.                                                         |
| Assistant                                        | Use Mantine for buttons, composer and conversation selector. Prototype Mantine Popover against US2 before replacing the overlay.                   | Focus return, outside interaction, and voice and draft continuity must survive the port.                         |
| Pending sign-out, CLI approval and Swagger retry | Use Mantine buttons with the existing forms and actions.                                                                                           | These are first-party controls. The embedded Swagger renderer retains its own UI.                                |
| Toast feedback                                   | Use Mantine core Notification with the existing announcement and dismissal behavior.                                                               | The existing provider can render the new visual component without a new package.                                 |
| Audit Trail                                      | Keep Mantine DataTable and the existing separate pager.                                                                                            | It already pages through remote results, and its pager preserves focus and recovery.                             |
| Notifications log                                | Adopt Mantine DataTable for bounded server-side pages. Reuse the Audit Trail pager pattern where it preserves focus.                               | The current query returns only the newest 50 matching rows. Paging the loaded array cannot expose older matches. |
| Users, personal and admin tokens                 | Keep Mantine Table. Revisit Users or admin tokens when an agreed server-side search, sorting or pagination workflow warrants it.                   | Row actions, scope and token lifecycle already work. A grid alone adds no workflow.                              |
| Background Jobs, Ops Health and Teams            | Keep the current bounded lists, cards and semantic displays. Revisit Jobs when operators need historical filtering or paging beyond the latest 25. | These are summary and status views today.                                                                        |

Mantine DataTable is already installed and compatible with the project's Mantine major version. Use the existing Mantine provider and CSS layers. See the [Mantine Menu](https://mantine.dev/core/menu/), [Mantine Popover](https://mantine.dev/core/popover/), [Mantine Table](https://mantine.dev/core/table/), and [Mantine DataTable pagination](https://icflorescu.github.io/mantine-datatable/examples/pagination/) documentation.

## Success criteria

- **SC-001** Production-browser checks cover keyboard use at 390 px and at desktop width, plus touch use at 390 px. Both saved themes and one non-English locale render readable, usable account and Assistant controls. The existing 390 px event-filter regression still passes.
- **SC-002** Given at least 51 matching notification records, an administrator can reach an older record and return, change filters while a request is pending, and recover from a failed request. An unauthorized user cannot read a later page.
- **SC-003** Audit paging, focus restoration and downloads still pass their regression checks. Users, tokens and Jobs keep their existing responsive behavior.
- **SC-004** A source inventory accounts for every remaining first-party shadcn/Radix import. Each is removed or listed with its specialized exception and the interaction that justified retaining it.

## Assumptions and scope

- Spec 023 records the completed migration. This follow-up plans remaining first-party UI work and one new log navigation workflow.
- Server-rendered shells, role checks, data models, Assistant and provider contracts, and notification delivery are outside the migration work. The log can gain bounded pagination without changing its legacy caller behavior.
- Keep Tailwind for responsive layout and semantic HTML for structure. Specialized integrations keep their domain behavior.
- Implementation sequencing follows [Active Specs](../../ACTIVE_SPECS.md). Spec 014 remains open.
