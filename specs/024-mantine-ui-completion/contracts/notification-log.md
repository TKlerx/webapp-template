# Contract — Notification log pagination

`GET /api/notifications` remains platform-admin-only under the configured base path. The endpoint retains the existing authentication, event-type and status validation, and notification row shape.

| Request                             | Response                                                                                                                                                                                       |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Without `page`                      | Existing `200 { notifications }` shape and latest-50 behavior.                                                                                                                                 |
| With `page=1` or a later valid page | `200 { notifications, page, limit, total }`. `limit` is 50, `total` is the count after both filters, and `page` echoes the validated request.                                                  |
| Invalid `page`                      | `400` with the existing JSON error envelope. Require a single positive decimal integer and a signed 32-bit-safe offset. Empty, repeated, fractional, negative and overflow inputs are invalid. |
| Valid page beyond the results       | `200` with an empty `notifications` array and the real filtered total. The caller can recover using `max(1, ceil(total / limit))`.                                                             |

Paginated reads use `createdAt DESC, id DESC` and `skip = (page - 1) × limit`. Count and page use the same filters. Stable traversal applies to a fixed result set. The initial server-rendered view uses the same paged query directly. Settings endpoints and authorization remain as before.
