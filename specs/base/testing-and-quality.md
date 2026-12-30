# Testing And Quality

## Purpose

This document summarizes how quality is enforced across the starter.

## Testing Layers

### Unit Tests

Tooling:

- Vitest

Coverage focus:

- auth helpers
- RBAC rules
- route authorization
- audit logic
- health logic
- background jobs route
- background jobs dashboard page

### End-To-End Tests

Tooling:

- Playwright

Coverage focus:

- local login
- logout
- SSO login behavior
- revoked access handling
- theme persistence
- default dark theme for users without a saved preference
- dashboard shell navigation and avatar menu reachability
- opaque dropdown, popover, and language submenu rendering in light and dark themes
- user management flow
- RBAC enforcement
- background jobs admin dashboard

### Python Worker Tests

Tooling:

- Python `unittest`

Coverage focus:

- worker job processing
- PostgreSQL claim / complete / fail transitions

## Validation Pipeline

```mermaid
flowchart TD
    Start[validate.py]
    Typecheck[Typecheck]
    Lint[Lint]
    Duplication[Duplication]
    Semgrep[Semgrep]
    Utf8[UTF-8 Check]
    Cooldown[Dependency Cooldown Check]
    Trivy[Trivy Supply-Chain Audit]
    Unit[Vitest]
    E2E[Playwright]
    Continuity[Continuity]

    Start --> Typecheck
    Typecheck --> Lint
    Lint --> Duplication
    Duplication --> Semgrep
    Semgrep --> Utf8
    Utf8 --> Cooldown
    Cooldown --> Trivy
    Trivy --> Unit
    Unit --> E2E
    Unit --> Continuity
```

## Validation Modes

`python validate.py` defaults to `all`. `quick` checks TypeScript and runs
`uv run --locked ty check src tests` followed by Ruff annotation checks
in `worker`. The same pair of checks is required
in `all`, `commit` and CI's `full` phase. See the [worker guide](../../worker/README.md)
for strictness differences and Ruff annotation checks.
`partial CHECK...` runs only named checks, once in request order.
`--list` shows names, `--plan` previews without executing, and `--json` reserves
stdout for one report. Unknown selections fail before execution (exit 2).
Required checks fail closed and independent checks continue (exit 1 on failure).
`full` includes `quick` and `all`, but not continuity or commit/push actions.

### `all`

Run the secret scan, `quick`, `quality` and `test`, in that order. `quality`
includes input validation, lint and formatting, architecture and duplication,
Python and Go quality, Semgrep, runtime credentials, logging, UTF-8, dependency
cooldowns, template provenance, specifications and OpenTofu. `test` runs the
worker and application suites. Use `python validate.py all --plan` to see the
exact check names without starting tools or services.

### `full`

Heavier validation:

- everything in `all`
- Trivy supply-chain audit for app, migration, worker, Docker/Compose, and OpenTofu artifacts
- Playwright E2E tests
- production dependency audit

### `continuity`

- checks whether `CONTINUE.md` / `CONTINUE_LOG.md` require refresh

### `commit`

- runs validation
- refreshes and stages continuity files
- then performs commit flow

## Dependency Safety Gates

### pnpm

- must honor `minimumReleaseAge`
- repo config requires `minimumReleaseAge: 4320`

### uv

- must support `--exclude-newer`
- worker config requires `exclude-newer = "1 week"`

### Trivy

- scanner image must be pinned by `sha256` digest
- scanner image release timestamp must be at least 7 days old
- app, migration, and worker runtime image scans block on fixable High/Critical findings
- runtime image scans ignore unfixed distro findings until an upstream fix exists
- Azure OpenTofu, Dockerfile, and Compose config scans block on High/Critical findings

## Quality Expectations

- no failing typecheck
- no failing lint
- no blocking semgrep findings
- no invalid UTF-8 in tracked/untracked text candidates
- no unsupported dependency-tooling environment
- shared app shell changes should be validated at mobile, tablet, and desktop widths when they affect navigation, dropdowns, or theme tokens

## Joern Advisory Remediation Contract (2026-10-29)

- Review every reported path against its complete source-to-sink behavior before
  changing application code. Several paths may share one behavior and one fix.
- Apply warranted boundary fixes together with behavior regressions. Prove local
  redirect origin/path policy, accepted and rejected OAuth destinations, consent
  outcome/query preservation, and the separation of secret names from values.
- Retain raw advisory findings and document individual dispositions with evidence.
  Reviewed model limitations do not require cosmetic application rewrites or
  source/sink/rule suppressions. Zero open provider alerts is a separate metric
  from zero raw static-analysis candidates.
- A fresh Joern run MUST retain all unsafe/safe controls, extraction-coverage,
  source/query-integrity and engine-failure gates. Both `validate` and
  `Joern security analysis` remain required before merging.
- Preserve historical feature sources; maintain the current baseline and
  consolidated requirements without renumbering archived requirement IDs.

## Residual Risks

Even when the baseline validation passes, the following still deserve conscious attention:

- Docker runtime behavior
- production PostgreSQL migration behavior
- worker concurrency semantics under real load
- product-specific behavior added in derived repos
