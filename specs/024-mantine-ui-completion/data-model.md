# Data model — Mantine UI Completion

The existing `Notification` row and its related event provide the log and its event-type filter. Preserve the existing row field allowlist and exposure rules. No records or schema are added.

| Model       | Fields and rules                                                                                                                                                                                         |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Log query   | One-based page and optional event and status filters. Both filters apply before counting or paging. Rows order by `createdAt DESC, id DESC`.                                                             |
| Page result | Existing notification rows and paged metadata `page`, `limit`, `total`. Total counts all rows matching both filters. The displayed status counts derive only from the committed rows.                    |
| View state  | Keep the pending or failed query distinct from the last successful query and result. A new filter requests page one. Retry uses the failed query. Return restores the successful query with its filters. |

Only the latest log request can commit rows, metadata or error state. A request beyond the end returns an empty page and the matching total. If that page no longer exists, offer the last valid page for the same filters, or page one for an empty result. Event settings retain their own pending-state tracking.
