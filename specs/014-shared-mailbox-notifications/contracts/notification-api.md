# Notification API contract

All paths are under the configured application base path.

- A platform admin can change an assignment with `PATCH /api/users/{id}/scopes/{scopeId}` and `{"assigned":true}` or `{"assigned":false}`. It returns `{"changed":true}` for a changed assignment and `{"changed":false}` for a no-op. An unknown user or scope returns HTTP 404.
- A platform admin can patch `/api/notifications/settings/{eventType}` with any of `enabled`, `notifyAffectedUser`, `notifyActingAdmin`, and `recipientRoles`. For example, `{"notifyAffectedUser":false,"notifyActingAdmin":true,"recipientRoles":["SCOPE_ADMIN"]}` updates recipients without changing the enabled flag. The response contains the current `config`.
- `GET /api/notifications?page=1&notificationId=known-id` finds an exact match and returns `{ notifications, page, limit, total }`. Without `page`, the response remains `{ notifications }`. For a scope admin, all result rows and totals are restricted to events attributed to the admin's current scopes. Unknown and out-of-scope IDs yield an empty result.
