# Quickstart: Shared Mailbox Notifications

**Date**: 2026-04-19

## Current Scope

The implemented first slice provides a reusable mail abstraction with a Microsoft Graph provider. It can:

- list messages from a shared mailbox
- fetch a message by ID
- send a message from the shared mailbox

The application also queues notifications for user and scope changes, including first-time SSO account creation. The worker records each delivery attempt and can poll the mailbox automatically when `MAIL_POLL_INTERVAL_SECONDS` is positive.

## Prerequisites

- Node.js and pnpm installed
- Project dependencies installed with `pnpm install`
- Microsoft 365 / Azure app registration configured for Graph mail access
- Environment variables set for:
  - `GRAPH_TENANT_ID`
  - `GRAPH_CLIENT_ID`
  - `GRAPH_CLIENT_SECRET`
  - `MAIL_PROVIDER=graph`
  - `MAIL_DEFAULT_MAILBOX=<shared-mailbox@example.com>` (recommended)

## Example Usage

Create a mail client inside server-side code:

```ts
import { createMailClient } from "@/lib/mail";

const mail = createMailClient();

const inbox = await mail.listMessages({
  top: 10,
  unreadOnly: true,
});

const message = await mail.getMessage({
  messageId: inbox.messages[0]?.id ?? "",
});

await mail.sendMessage({
  subject: "Shared mailbox smoke test",
  body: {
    contentType: "text",
    content: "Hello from the shared mailbox abstraction.",
  },
  toRecipients: [{ address: "user@example.com" }],
});
```

## Key Files

- `src/lib/mail/types.ts` - provider-neutral interface and payload types
- `src/lib/mail/provider.ts` - provider selection and configuration checks
- `src/lib/mail/graph.ts` - Microsoft Graph transport and mapping
- `docs/mail.md` - operator/developer documentation
- `tests/unit/mail-provider.test.ts` and `tests/unit/graph-mail.test.ts` - focused validation

## Validation Commands

```powershell
pnpm exec tsc --noEmit
pnpm exec vitest run tests/unit/mail-provider.test.ts tests/unit/graph-mail.test.ts
.\validate.ps1 all
```

## Acceptance checks

1. Use a disposable PostgreSQL database and a mocked Graph transport for the automated API, browser, and worker suites.
2. Verify a first-time SSO or scope change queues localized mail. Simulate a transient provider failure and verify exponential scheduling and the attempt history. Simulate revoked credentials and verify the platform-admin alert.
3. Verify recipient changes as a platform admin. As a scope admin, look up a known older notification by ID and confirm records outside the assigned scope and settings access remain unavailable.
4. For live acceptance, use an authorized Microsoft 365 test mailbox. Set the polling interval, send a test message, and measure ingestion. Record outbound delivery timing and first- or second-attempt success evidence separately from Graph acceptance.
