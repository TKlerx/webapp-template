# Clarifications — Mantine UI Completion

- The completed migration in Spec 023 is the baseline. Spec 024 covers first-party interactive controls. Keep native forms, semantic structure, and the third-party Swagger renderer.
- Preserve the Assistant's existing focus, dismissal, draft, and voice behavior. Retain the current overlay if the Mantine prototype fails parity.
- Audit Trail keeps DataTable and its existing pager. Notifications adds opt-in server paging in fixed 50-row pages. Existing unpaged API callers retain their response and current access rules. Status counts describe the displayed page.
- Users and token lists continue with core Mantine Table. Background Jobs retains its bounded recent-items view. Spec 014 retains notification delivery and scoped access.
- The user authorized implementing Spec 024 while Spec 014 remains open on 2026-11-29.
