# Webapp Template

A reusable web application template built from the extracted platform core of the original product.

Standalone template repo:

- `https://github.com/TKlerx/webapp-template`

Template provenance files:

- `TEMPLATE_VERSION.md`
- `.template-origin.json`
- refresh helper: `pnpm run template:stamp`

These files are intentionally committed into the template so copied repos still retain a visible upstream baseline even if Git history is removed.

## Includes

- Next.js 16 app router
- Prisma data model with PostgreSQL in development, tests, and deployment
- Go-based `starterctl` CLI with PAT-backed API access and GoReleaser packaging
- uv-managed Python worker skeleton for background jobs
- Azure SSO and local login
- mail abstraction layer with Microsoft Graph-backed shared mailbox read/send support
- role-based access control
- user administration
- dashboard home screen
- globally available chat and voice assistant with authenticated app tools
- audit trail and export
- i18n, theme toggle, responsive UI
- Vitest, Playwright, Semgrep, duplication checks
- repo-local pnpm and uv dependency cooldown policy
- continuity workflow with `CONTINUE.md` and `CONTINUE_LOG.md`

## UI components

Mantine is the default for new and migrated interactive UI. The Users page,
Audit Trail, and account menu's theme toggle already use Mantine. Existing
shadcn/Radix components remain available.

Use the shared theme provider and CSS tokens. Import the layered styles and
their dependencies where the feature uses them. Keep shared styles in
`src/app/globals.css`. See the [theme guide](docs/theme-design.md) and
[migration plan](docs/mantine-migration-plan.md).

## Chat and voice assistant

The Assistant button is available throughout the signed-in app. Chat and voice
transcripts autosave to PostgreSQL for the signed-in user and survive refresh
and later sign-ins. Use the conversation selector to reopen recent chats, or
the New and Delete buttons to start fresh or remove a conversation. Starter
tools open supported pages, read your profile, and list job statuses through
the existing permission checks.

Apply migrations through the [deployment flow](#docker-deployment) before deploying this
version: saved history requires the new `AssistantConversation` table. Each
conversation stores up to 100 text turns; the selector shows the 50 most recently
updated conversations. Only the owner can read or change a conversation.
Save failures retain the current messages and offer Retry; conflicting changes
from another tab require an explicit reload before continuing. The current tab
keeps unsaved text in session storage so a reload can recover it. Successful
autosave removes the temporary draft.

Configure `AZURE_OPENAI_RESOURCE_NAME`, `AZURE_OPENAI_API_KEY`, and
`AZURE_OPENAI_CHAT_DEPLOYMENT` for chat. Voice additionally requires
`AZURE_OPENAI_REALTIME_DEPLOYMENT` (an Azure Realtime deployment) and optionally
`AZURE_OPENAI_REALTIME_VOICE` (defaults to `marin`). Configure these in the app's
server environment. For Compose, set them in `.env.docker` or `.env`. The API key stays on the server. For keyless Compose deployments, provide a
managed identity or workload identity that the app container can use. For
workload identity, set `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, and
`AZURE_FEDERATED_TOKEN_FILE`, and mount the token file read-only at that path. Voice requires HTTPS or
localhost and browser microphone permission. Closing the panel stops the microphone.
API-key authentication is the default. For keyless authentication, set
`AZURE_OPENAI_AUTH_MODE=entra` to use `DefaultAzureCredential`, or `azure-cli`
for a local Azure CLI login (optionally selecting `AZURE_TENANT_ID`). Grant that
identity access to the chosen Azure OpenAI resource. No API key is needed in
either keyless mode; resource/deployment settings remain environment configuration.

The real Azure audio smoke test is optional and skipped by ordinary validation
and CI. In a temporary shell, configure Azure as above, set
`ASSISTANT_LIVE_AUDIO=1` and `ASSISTANT_LIVE_AUDIO_FILE` to an absolute path to a
48 kHz mono synthetic speech WAV (with several seconds of leading silence), then
run `pnpm exec playwright test tests/e2e/assistant-live.spec.ts`. It uses an isolated
test account/database, verifies a real profile tool call and non-silent received
audio, and checks microphone cleanup. It consumes Azure capacity. Unset the opt-in
flag afterward; never commit deployment values, keys or access tokens.
Conversation text, tool results, and enabled microphone audio are sent to Azure
OpenAI. Saved history contains only user/assistant text, including voice
transcripts; raw audio, system instructions and tool results are not persisted.
The model receives the most recent 24 text turns, independently of saved history.

Voice uses native Realtime speech input and streamed spoken replies, with live
transcripts in the panel. Speak over a reply or use **Stop response** to interrupt
without ending the microphone session. Typed messages also enter the live
conversation while voice is enabled. Voice sessions end after five minutes or
when the panel closes; the next session receives the recent text conversation.

Text chat and Realtime share server-owned tool definitions and instructions.
Voice tool calls go through the authenticated `/api/assistant/tools` route,
which rechecks the current session and validates arguments on every call. This
transport needs no process-local session registry or additional database tables.
Extend the tools in `src/services/assistant.ts` using existing authenticated services
when adding product-specific actions. Without Azure configuration the rest of
the template works, and the panel reports that the assistant is unavailable.

## Base Spec

The repo baseline is documented in `specs/base/`:

- `specs/base/architecture.md`
- `specs/base/runtime-and-ops.md`

Read those files before creating new product-specific specs.

## Template Maintenance

Treat this repo as the upstream template for downstream apps created from it.

Recommended workflow:

1. Fix shared bugs in the downstream app where you discovered them.
2. Port the generic part of that fix back into this template repo as a small, focused commit.
3. Add or update tests in this template for that shared behavior.
4. Re-apply the same fix to other downstream apps by cherry-picking the focused commit or porting the same small diff.

Guidelines:

- Keep shared subsystems in similar paths across apps when possible.
- Separate template-worthy fixes from app-specific feature work.
- Prefer small commits such as `fix(auth): ...` over large mixed changes.
- If a subsystem like auth needs repeated cross-app fixes, consider extracting it into a shared package later.
- Downstream apps should keep `TEMPLATE_VERSION.md` and `.template-origin.json` so they know which upstream template commit they are based on.
- After creating a downstream app or after pulling upstream template fixes, run `pnpm run template:stamp` and commit the updated provenance files.

## Validation

Use Python 3.11+ (`python` on PATH for pnpm scripts). `pnpm run validate`
uses `all`; `pnpm run validate:full` and CI use `full`. The shell and PowerShell
entry points forward to Python. Install the pinned pnpm dependencies, generate
the Prisma client and run `uv sync --all-groups --locked` in `worker` first.

```sh
python validate.py --list
python validate.py quick
python validate.py partial typecheck ty
python validate.py full --plan --json
python validate.py precommit
python validate.py prepush
python validate.py all
python validate.py e2e
python validate.py full
```

`--json` sends progress and child output to stderr. Exit codes: 0 success or
preview, 1 failed checks, 2 invalid selection. `full` adds production audits,
the existing Docker supply-chain audit (requires `pwsh`) and Playwright to
`all`. Missing tools fail required checks. Only the interactive `commit` phase
can stage, commit and push. Run the runner tests with
`python -B -m unittest discover -s scripts -p test_validate.py`.

Playwright E2E defaults to a local PostgreSQL container named
`webapp-template-e2e-postgres` on host port `55432`. Playwright creates a
uniquely named `_test` database in that container and removes it when the run
ends. A separate database such as
`business_app_starter_manual` can be used for manual exploration.

Set `TEST_DATABASE_URL` to use an existing PostgreSQL database whose name ends in
`_test`. The setup applies Prisma migrations and seeds an empty database.
An explicit URL works with native PostgreSQL and stays in place after the run.
Use `E2E_REUSE_SERVER=1` with an explicit URL to reuse a running test server.

`precommit` is the fast local hook phase: TypeScript typecheck,
dependency-cruiser architecture, and jscpd duplication.
`prepush` is the medium local hook phase: ESLint complexity/function-size
ratchets plus Python quality/complexity checks. Set
`RUN_FULL_VALIDATION_ON_PUSH=1` to run `full` before pushing instead.
`all` includes TypeScript, Python, and CLI quality checks plus dependency cooldown
validation for pnpm and uv support.
`full` also runs the Trivy supply-chain audit gate before production dependency
audits and E2E tests.

Quality checks can also be run independently:

```powershell
pnpm run quality:ts
pnpm run quality:python
pnpm run quality:cli
```

`quality:ts` runs blocking ESLint complexity, SonarJS cognitive-complexity,
function-size, and jscpd duplication thresholds. Production TypeScript also
uses typed ESLint checks for unhandled/misplaced promises and unsafe `any`
values. Dependency Cruiser blocks runtime import cycles, server imports of UI,
component imports of services, and component imports of database clients;
type-only imports remain allowed.
`quality:python` runs Ruff, including its Bandit-derived `S` security rules, and
standalone Bandit against worker production code, plus blocking Xenon and
complexipy complexity thresholds with Radon reporting. Bandit is a locked development
dependency and blocks on findings of any severity. Ruff also scans tests, allowing
assertions only in `tests/`; reviewed scanner exceptions have line-specific
explanations beside the affected code.
`quality:cli` runs Go formatting checks, `go vet`, Staticcheck, a blocking
gocyclo complexity threshold, `go test`, and `go build` for the CLI package.

Complexity thresholds are set to the current repo baseline and block
regressions by default:

- TypeScript cyclomatic complexity: 56
- TypeScript cognitive complexity: 24
- TypeScript function size: 520 nonblank, non-comment lines
- Python Xenon: max absolute F, max module C, max average B
- Python Radon cyclomatic complexity: 44
- Python complexipy cognitive complexity: 46
- CLI Go cyclomatic complexity: 15
- jscpd duplication: 3.1%

To bypass only the numeric threshold blockers during an intentional transition,
set `QUALITY_THRESHOLDS_BYPASS=1`. Formatting, lint correctness, tests, security
scans, and other non-threshold checks still run normally.

API routes must read bodies through `parseJsonBody` or `parseFormBody` from
`src/lib/validation.ts`, using strict Zod schemas. ESLint rejects direct body
reads in API routes and API services. The form parser rejects duplicate fields. `pnpm run
validation:inputs` tests malformed JSON/forms, unexpected fields, API error
response shapes, and worker delivery payloads before side effects. It runs in
`all`, `full`, `quality`, and `commit`. Python delivery models forbid unknown
fields and type coercion; Teams content types are limited to `html` and `text`.

## CLI

The Go CLI lives in [`cli/`](./cli/) and has its own guide at [`cli/README.md`](./cli/README.md).

For day-to-day CLI usage, see the user guide at [`docs/cli-user-guide.md`](./docs/cli-user-guide.md).
It now starts with a short copy/paste CLI cheat sheet for the most common workflows.

That guide covers:

- building `starterctl`
- local PAT-based configuration
- smoke testing against `http://localhost:3270`
- manual cross-platform builds
- GoReleaser snapshot packaging

Create local GoReleaser archives with:

```powershell
pnpm run cli:dist
```

Install downloaded or locally built CLI release archives into the deployment
artifact folder with:

```powershell
$env:CLI_RELEASES_SOURCE_DIR='.\cli\dist'
pnpm run cli:install-releases
```

## Local Development

Configure `.env` from `.env.example`: set `POSTGRES_PASSWORD` and match it in the PostgreSQL `DATABASE_URL`. Start Docker/Rancher Desktop, then:

```powershell
pnpm run db:up
pnpm run prisma:generate
pnpm run prisma:deploy
pnpm run prisma:seed
pnpm run dev
```

`db:up` starts only PostgreSQL on loopback port 5432 with a persistent development volume. `db:stop` stops it without deleting data. The web app, worker and migrations use the same PostgreSQL schema; deployed runtime-specific credentials remain separate. Missing or unsupported database URLs fail explicitly.

For database-backed tests, run `node scripts/ensure-e2e-db.mjs` once before `pnpm test` or the worker tests. It creates a separate test database on port 55432. Existing SQLite files are retained for explicit data export/import if needed; this change does not automatically transfer their contents.

## Docker Deployment

- Local development and Docker deployments both use PostgreSQL.
- For a new installation use the [four-login Compose example](docs/docker-setup.md), then start with `pnpm docker up`. Before upgrading a shared login, [transfer ownership and split the roles](docs/runtime-credentials.md#postgresql-rollout).
- Production requires distinct `POSTGRES_ADMIN_DATABASE_URL`, `APP_DATABASE_URL`, `WORKER_DATABASE_URL` and `MIGRATION_DATABASE_URL`. The migration service provisions logins and reconciles grants after Prisma; running Prisma alone does not install runtime permissions.
- Docker services receive explicit allowlisted environment variables; the Postgres container only receives `POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD`.
- `pnpm docker build app migrate worker` builds the production app, migration, and worker images.
- `pnpm docker up -d worker` starts the Python background worker against the same Postgres database.
- Review [`docs/runtime-credentials.md`](./docs/runtime-credentials.md) before adding secrets to app, worker, or migration environments.
- `sh ./scripts/deploy.sh` now performs a pre-deploy PostgreSQL dump, applies migrations, and restarts the app and worker. Set `CLI_RELEASES_BUILD_DURING_DEPLOY=docker` to build `starterctl` release archives in a GoReleaser container, `CLI_RELEASES_BUILD_DURING_DEPLOY=true` to build with host tools, or `CLI_RELEASES_SOURCE_DIR=/path/to/artifacts` to install prebuilt archives.
- Manual PostgreSQL backup: `sh ./scripts/backup-postgres.sh`. Dumps are written to `./backups/postgres/business-app-starter-<UTC-timestamp>.dump` and validated with `pg_restore -l`.
- [Guarded PostgreSQL restore](docs/docker-setup.md#restore): check the target and archive type first. The script validates the dump, takes a safety backup by default, provisions logins, restores atomically, migrates, reconciles permissions and seeds before restarting services. Legacy shared-owner dumps require `RESTORE_LEGACY=true`.

## Mail Integration

- The current mail abstraction lives under [`src/lib/mail`](./src/lib/mail/) and currently supports the `graph` provider only.
- The first implementation supports reading mailbox messages and sending mail through Microsoft Graph with application credentials.
- Configure `GRAPH_CLIENT_ID`, `GRAPH_CLIENT_SECRET`, `GRAPH_TENANT_ID`, `MAIL_PROVIDER=graph`, and `MAIL_DEFAULT_MAILBOX` in your environment.
- For shared mailboxes, assign the needed Graph mail permissions to the Entra app and scope access appropriately in Exchange.
- See [`docs/mail.md`](./docs/mail.md) for the current abstraction shape, environment variables, permissions, and sample usage.

## Monitoring And Logging

- Request IDs are assigned in middleware and returned as the `x-request-id` response header.
- Structured JSON logs are emitted through `src/lib/logger.ts` and redact common secrets automatically. See [`docs/logging.md`](./docs/logging.md) for event naming, safe metadata, worker logging, and guardrail rules.
- Runtime process failures are captured in `src/instrumentation.ts`.
- Health checks are exposed at `/api/health` with process and database status.
- Build metadata is exposed at `/api/version` and shown in the app badge from `APP_ENVIRONMENT`, `APP_VERSION`, `APP_REVISION`, `APP_BUILD_ID`, and `APP_BUILT_AT`; CI/deploys should set these from the commit, run id, and release/tag instead of committing generated version files.
- `LOG_LEVEL` controls severity filtering. `ENABLE_REQUEST_LOGGING=true` enables opt-in request completion logs.

## Dependency Safety

- pnpm requires a minimum release age of 4,320 minutes in `pnpm-workspace.yaml`
- uv worker resolution is configured with `exclude-newer = "1 week"`
- `validate.py` fails if the installed pnpm or uv version does not support those controls
- Trivy runs from a repo-pinned digest image and must satisfy the same 7-day
  scanner release cooldown. Override only with
  `-AllowTrivyCooldownOverride` for an approved emergency.
- Trivy runtime image scans block fixable High/Critical vulnerabilities; unfixed
  distro findings are ignored by the gate until an upstream fix exists.

Run the Trivy gate directly when you only need image/IaC supply-chain checks:

```powershell
pnpm run supply-chain:audit
```

Reports are written under `.artifacts/supply-chain-audit/`.

## Suggested Next Step

Clone the standalone template repo and continue product-specific work from there instead of from the original worktree.

## License

This template is licensed under the [MIT License](LICENSE), allowing private
and commercial reuse. Third-party dependencies and bundled resources retain
their respective licenses and notices.
