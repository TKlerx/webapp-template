# Research — Mantine UI Completion

## Account controls and feedback

**Decision.** Use Mantine Menu with its nested menu support. Keep the native forms for sign-out and CLI approval, and keep the existing theme and locale persistence. Render existing toast items through Mantine core Notification with its close button disabled. The toast provider retains the polite live region and dismissal timing.

**Rationale.** The existing components already own permissions, navigation and request handling. Replacing the presentation preserves those seams. A new notification system or app shell would expand the change without adding a requested behavior. [Mantine Menu](https://mantine.dev/core/menu/) · [Mantine Notification](https://mantine.dev/core/notification/)

## Assistant overlay

**Decision.** Port the controls first and evaluate Mantine Popover separately against the existing Radix behavior. Keep the current overlay if parity would require rebuilding focus, positioning or dismissal behavior.

**Rationale.** The current overlay prevents outside-interaction dismissal and closes through explicit control or Escape. Closing stops voice and saves conversation history. The candidate needs explicit outside-click and focus-return settings and one dismissal handler. Check focus enters the named panel before the first Escape. A modal or drawer would change interaction semantics. [Mantine Popover](https://mantine.dev/core/popover/)

**Prototype result.** Retain Radix Popover for the Assistant overlay. In the production Chromium probe, Mantine Popover opened the named panel and Escape closed it, but keyboard focus did not return to the launcher even with focus return enabled. Keeping the current non-modal focus behavior avoids reimplementing dismissal and restoration. The controls inside the overlay use Mantine.

## Notification history

**Decision.** Offer an opt-in one-based page and a fixed limit of 50. On paged requests, query the count and bounded rows with the same filter in a single repeatable-read transaction. Order by creation time and ID, both descending. Keep the existing legacy path free of a count query.

**Rationale.** Page numbers and a count make Previous and Next predictable and support recovery when a page disappears. The short read transaction keeps metadata consistent with the returned page. The contract guarantees stable traversal of fixed data. Newly arriving records can shift offset pages between requests. Client-side slicing cannot reach records outside the current 50, and cursor navigation would add state to support returning, retrying and recovering out of range.

**Presentation.** Use DataTable for row rendering and the current Audit Trail approach for a separate keyboard-aware pager. Keep settings save state independent. Count only displayed records in the status cards and label that scope. Users and tokens continue to use Mantine Table, and Background Jobs retains its recent-items view. [Mantine DataTable](https://icflorescu.github.io/mantine-datatable/examples/pagination/) · [Mantine Table](https://mantine.dev/core/table/)
